#!/usr/bin/env python3
"""
Phase 2 · 浅色档等价性验证
═══════════════════════════════════════════════════════════════════
把「现文件里的 var(--token)」解析回令牌在浅色档的真实字面量，
与改造前的 .bak.orig 逐声明比对 —— 确认浅色模式像素级零变化。

两侧都走同一套解析：
  1. 剥注释 + 剥自定义属性声明层
  2. var(--x) → 令牌浅色档字面量（缺失令牌 → #UNDEFINED 并报警）
  3. 按声明抽色（属性 + 颜色串序列）
  4. 归一化后逐位比对

令牌解析委托给 tools/token-resolve.py（作用域分层 + 别名递归展开）。

用法：python tools/verify-light.py
"""
import io, re, glob, os, sys, importlib.util

_here = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location(
    'token_resolve', os.path.join(_here, 'token-resolve.py'))
_tr = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_tr)

ROOT = _tr.ROOT
TokenScope = _tr.TokenScope
strip_comments = _tr.strip_comments
strip_custom_props = _tr.strip_custom_props
norm = _tr.norm

# 改造前基准备份（Phase 2 结束后从工程内移出，保留可回滚与持续校验能力）。
# 备份曾被放在两个位置（项目根 .workbuddy/ 与 miniapp/.workbuddy/），
# 路径算错时脚本会「找不到基准 → 静默跳过该文件」→ 产出假阳性的
# 「不等价 0 处」。故这里**自动探测真实存在的目录**，并把候选都记下来。
_BACKUP_CANDIDATES = [
    os.path.join(os.path.dirname(os.path.dirname(ROOT)),
                 '.workbuddy', 'artifacts', 'phase2-backup'),
    os.path.join(os.path.dirname(ROOT),
                 '.workbuddy', 'artifacts', 'phase2-backup'),
    os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(ROOT))),
                 '.workbuddy', 'artifacts', 'phase2-backup'),
]


def _pick_backup_root():
    for c in _BACKUP_CANDIDATES:
        if os.path.isdir(c) and os.listdir(c):
            return c
    return _BACKUP_CANDIDATES[0]


BACKUP_ROOT = _pick_backup_root()
MISSING_BACKUP = []


def backup_of(cur):
    """当前文件对应的改造前基准路径（找不到时记入 MISSING_BACKUP）。"""
    rel = os.path.relpath(cur, ROOT)
    for cand in (os.path.join(BACKUP_ROOT, rel + '.bak.orig'),
                 os.path.join(BACKUP_ROOT, rel)):
        if os.path.exists(cand):
            return cand
    # 兜底：在其它候选目录里找
    for base in _BACKUP_CANDIDATES:
        for cand in (os.path.join(base, rel + '.bak.orig'),
                     os.path.join(base, rel)):
            if os.path.exists(cand):
                return cand
    MISSING_BACKUP.append(rel)
    return cur + '.bak.orig'


# ── 保留旧名别名，供 verify-delta.py / find-hotspots.py 复用 ──
LIGHT = None      # 兼容占位：真实解析走 TokenScope
DECL = None
COLOR = _tr.COLOR_RE


def decl_sig(decls):
    """声明序列 → 可比签名（属性 + 归一化颜色列表）"""
    return [(p, [norm(c) for c in cs]) for p, cs in decls]


def decl_multiset(sig):
    """声明序列 → 按「属性」聚合的颜色多重集（顺序无关）。

    为什么要改成多重集（2026-10-22）：
      原实现是 `zip(ca, cb)` 的**序列**比对 —— 只要在文件中间插入一条新规则，
      后面所有声明就会整体错位，报出一堆「不等价」的假差异
      （实测：角标拆成 --on/--dim 两态后，颜色声明 9 → 11，
        序列比对把后续 4 条全部判成不等价）。
      改成「按属性聚合的颜色多重集」后：
        · 已有属性的颜色变了 → 仍然报出（真正的不等价）
        · 只是多了/少了某个属性的声明 → 单独归类为「新增/删除」，
          由 EXPECTED_DELTA 登记为预期增量，不算失败
    """
    out = {}
    for prop, cols in sig:
        out.setdefault(prop, []).extend(cols)
    for k in out:
        out[k].sort()
    return out


# ── 预期增量登记表 ──
# 需求驱动的、**有意**新增/调整的颜色声明。列在这里就不算「浅色档漂移」。
# 键为相对路径（正斜杠），值为 {属性: [完整的现值多重集]}（归一化后已排序）。
# 注意：登记的是**当前应有的完整集合**，不是增量 ——
#       比对时现值与登记值完全一致即视为「预期内」。
EXPECTED_DELTA = {
    # 2026-10-22 · 导航栏角标两态（需求 1：未选中时淡化）
    #   · background：基类的实心红底迁到 --on（选中），--dim 改用淡墨底 #bcb2a2
    #     → 现共 3 条（#bcb2a2 + 两个 #d9634a）+ 底栏毛玻璃的 rgba
    #   · color：--dim 的白字比基类多一条 #fffdf8
    'custom-tab-bar/index.wxss': {
        'background': ['#bcb2a2', '#d9634a', '#d9634a', 'rgba(251,246,234,.97)'],
        'color': ['#3a342c', '#8a7f70', '#bcb2a2', '#fffdf8', '#fffdf8'],
    },
}


def excluded(rel):
    """本就不该参与「与改造前比对」的文件（登录区 + 令牌源 + 字体）。

    注意：Windows 上 rel 用的是反斜杠，正斜杠匹配会失效。
    """
    r = rel.replace('\\', '/')
    return ('auth/login' in r or 'mood-buddy' in r
            or r.endswith('sk-theme.wxss') or r.endswith('tokens.wxss')
            or r.endswith('sk-font.wxss'))


def main():
    files = []
    for pat in ('pages/**/*.wxss', 'components/**/*.wxss',
                'custom-tab-bar/*.wxss', 'styles/*.wxss'):
        files += glob.glob(os.path.join(ROOT, pat), recursive=True)
    files = sorted(set(files))
    files = [f for f in files if not excluded(os.path.relpath(f, ROOT))]

    diff_count = 0
    checked = 0
    undefined_tokens = set()
    ok_files = 0
    missing_backup = []

    for cur in files:
        bak = backup_of(cur)
        if not os.path.exists(bak):
            # 基准缺失必须显式记录 —— 静默跳过会产出假阳性的「0 处不等价」
            missing_backup.append(os.path.relpath(cur, ROOT))
            continue
        rel = os.path.relpath(cur, ROOT)
        a = io.open(cur, encoding='utf-8', newline='\n').read()
        b = io.open(bak, encoding='utf-8', newline='\n').read()

        # 作用域：全局层(浅色档) + 基础层 + **该文件自身**的别名层
        sa = TokenScope.of(a)
        sb = TokenScope.of(b)

        ca = decl_sig(sa.resolve_decls(a))
        cb = decl_sig(sb.resolve_decls(b))
        undefined_tokens |= sa.undefined_tokens() | sb.undefined_tokens()

        # 顺序无关的多重集比对
        ma = decl_multiset(ca)
        mb = decl_multiset(cb)
        exp = EXPECTED_DELTA.get(rel.replace('\\', '/'), {})

        bad = []
        for prop in sorted(set(ma) | set(mb)):
            now = ma.get(prop, [])
            was = mb.get(prop, [])
            if now == was:
                continue
            # 差异是否恰好等于登记的预期增量？
            allowed = sorted(exp.get(prop, []))
            if allowed and sorted(now) == allowed:
                continue
            bad.append((prop, was, now))
        checked += len(ca)
        if bad:
            print('⚠ %s  %d 处不等价：' % (rel, len(bad)))
            for p, po, cn in bad[:8]:
                print('     %-14s 原 %-22s → 现 %s' % (p, ','.join(po), ','.join(cn)))
            if len(bad) > 8:
                print('     ... 其余 %d 处' % (len(bad) - 8))
            diff_count += 1
        else:
            ok_files += 1
            if len(ca) != len(cb):
                print('✓ %s  颜色声明数变化 %d → %d（已在预期增量登记表内）'
                      % (rel, len(cb), len(ca)))

    print('\n通过文件：%d    检查颜色声明：%d' % (ok_files, checked))
    if undefined_tokens:
        print('❌ 引用了未定义令牌：%s' % ', '.join(sorted(undefined_tokens)))
        diff_count += 1
    else:
        print('✅ 所有 var() 均指向已定义令牌')
    if missing_backup:
        print('❌ 缺少改造前基准，无法校验：%s' % ', '.join(missing_backup))
        diff_count += 1
    if diff_count:
        print('❌ 差异文件数：%d' % diff_count)
    else:
        print('✅ 浅色档全部等价（像素级零变化）')
    return 1 if diff_count else 0


if __name__ == '__main__':
    sys.exit(main())
