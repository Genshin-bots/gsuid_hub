# 三、主题与样式系统

> 返回 [SKILL 主入口](../SKILL.md)。

## 3.1 主题状态来源

主题由 `ThemeContext` 统一管理：

```tsx
import { useTheme } from '@/contexts/ThemeContext';
const {
  mode,        // 'light' | 'dark'
  style,       // 'solid' | 'glassmorphism' | 'luminous' | 'liquid'
  color,       // 'red' | 'orchid' | 'blue' | 'green' | 'orange' | 'pink'
  iconColor,   // 'white' | 'black' | 'colored'
  themePreset, // 'default' | 'shadcn'
  sidebarLayout, // 'floating' | 'docked' | 'line'（仅分割线、无卡片底）
  borderRadius,  // 0–32 px → CSS --radius（全局圆角）
  uiScale,       // 85–120 % → html font-size
  sidebarDefaultCollapsed, // 侧边栏默认收起
  setMode, setStyle, setColor, setSidebarLayout,
  setBorderRadius, setUiScale, setSidebarDefaultCollapsed,
} = useTheme();
```

`iconColor` 通过 `html[data-icon-color]` 全局给 `.lucide` 上色。`Badge`（`data-slot="badge"`）、
`bg-primary` 选中 Tab、以及 `button` 内的图标必须 **inherit 文字色**，否则浅色主题 + 图标色「黑色」
时，黑底 Badge / 选中 Tab 上的 ICON 会看不见。覆盖规则在 `index.css` 末尾，改全局着色时不要削弱它。

侧边栏布局 class：`floating-sidebar` / `glass-sidebar` / `line-sidebar`（`line` 无卡片/阴影，仅 `border-right`）。

「杂项」各项均持久化到后端 `ThemeConfig`（`sidebar_layout` / `border_radius` / `ui_scale` / `shadow_intensity` / `sidebar_default_collapsed`），并镜像到 sessionStorage（`theme_sidebar_layout` 等）供首屏防闪。背景页的 `background_blur`（0–40px，默认 0，session 键 `theme_background_blur`）同样走这套持久化，但只模糊壁纸，不改 `blur_intensity`（卡片毛玻璃）。**新增主题字段的完整同步清单**（缺一处都会出 bug）：

1. 前端 `ThemeContext.tsx`：常量/state/早期 effect/applyTheme/saveToBackend/setter/getThemeConfig/applyThemeConfig/miscContext/useTheme 十处；
2. `api.ts` 的 `ThemeConfig` 接口；
3. `demoMock.ts` 的 `THEME_CONFIG`；
4. `main.tsx` 的 `THEME_KEYS` 清理列表；
5. 后端 `gsuid_core/webconsole/theme_api.py`：`DEFAULT_THEME_CONFIG` + `ThemeConfigRequest`（Pydantic 校验）+ `_clamp_config_dict`（二次夹紧）；
6. 三语言 `themes.json` + ThemesPage 杂项 Tab UI。

阴影强度（`shadow_intensity`，0–200%，默认 100）：写入 CSS `--shadow-strength`（0–2）。表面类（`glass-card` 家族 / 侧栏）的阴影 alpha 全部写成 `calc(基准 * var(--shadow-strength))`——**新增表面类阴影时也要照此接入**，否则不吃该配置。作用范围是主题表面类的投影；零散的 Tailwind `shadow-*` 工具类不受控（也不应再新增，见 §3.4.1）。

圆角实现约定：

- 唯一真相源是 CSS 变量 `--radius`（主题杂项写入，单位 px；默认 24px）。
- Tailwind `rounded-sm/md/lg/xl/2xl/3xl` 全部挂到 `--radius`（见 `tailwind.config.ts`）。
- `rounded-full` 与显式 `rounded-[Npx]` 不随主题变。
- `Badge` 默认 `rounded-md`（`calc(var(--radius) - 2px)`，与 Button 同档）。正圆序号等少数场景在调用处显式加 `rounded-full`。
- 新组件优先用 `rounded-lg` / `rounded-md` 等语义 token，**禁止**再硬编码与主题无关的大圆角。
- ⚠️ `.glass-card` / `.glass-card-flat` **类自身**声明了 `border-radius: var(--radius)`，且规则在 utilities 之后——要在表面类上用**更小**的自定义圆角必须加 important：`!rounded-[3px]`（例：RepeatGroupField）。

`ui_scale` 通过 `html { font-size: N×0.9% }` 缩放（基准系数在 `src/lib/uiScale.ts`，设置值 100 = 实际 90%），一切 rem 尺寸（含 `--layout-gutter`）同步缩放——**新代码尺寸一律用 rem/Tailwind 刻度，不要写 px 字号**，否则不吃缩放。

## 3.2 CSS 变量系统（HSL）

颜色用 CSS 变量定义（HSL 三元组，**不含** `hsl()` 包裹）：

```css
:root  { --primary: 220 70% 50%; --primary-foreground: 0 0% 100%;
         --background: 0 0% 100%; --foreground: 240 10% 4%; }
.dark  { --primary: 220 70% 60%; --background: 240 10% 4%; --foreground: 0 0% 98%; }
```

在 `tailwind.config.ts` 映射为 Tailwind 颜色：

```ts
colors: {
  primary: { DEFAULT: 'hsl(var(--primary))', foreground: 'hsl(var(--primary-foreground))' },
  background: 'hsl(var(--background))',
  foreground: 'hsl(var(--foreground))',
}
```

使用时用语义色，**禁止硬编码颜色值**：

```tsx
<div className="bg-background text-foreground border-border/50">
<span className="text-primary bg-primary/10">
```

## 3.3 颜色规范

- 用 Tailwind 语义变量：`text-primary`、`bg-primary/10`、`border-border/50`。
- 状态色约定：成功 `text-green-500`，警告 `text-amber-500`/`text-yellow-500`，错误 `text-red-500`。
- 避免硬编码 `bg-green-500` 等（除非语义明确且有注释，如危险操作红色）。

## 3.4 `glass-card`：始终应用，禁止 `isGlass &&` 条件判断 ★★

`glass-card` CSS 类**已经**通过 `[data-style]` 选择器自动适配不同主题，并在 `.dark` 下做暗色优化：

- `[data-style="glassmorphism"]` → 半透明背景 + `backdrop-filter: blur()`
- `[data-style="solid"]` → 不透明背景，无模糊效果
- `.dark` → 更低透明度

因此**应始终直接应用 `glass-card`**，无需读 `style` 判断：

```tsx
// ✅ 正确：直接应用，CSS 自动按 data-style 切换
<Card className="glass-card">
<DialogContent className="… glass-card">
<AlertDialogContent className="glass-card">
<div className="rounded-lg p-4 glass-card">
```

```tsx
// ❌ 历史反模式：纯色模式下丢失统一样式
const isGlass = style === 'glassmorphism';
<Card className={cn(isGlass && "glass-card")}>
<Card className={cn(isGlass ? "glass-card" : "border border-border/50")}>
```

> 现状：全站绝大多数页面已是「始终 `glass-card`」写法。**新代码一律用始终应用写法**；遇到旧的 `isGlass && / isGlass ?` 条件写法应顺手改正。详见 [§10 已知坑 P-2](./10-pitfalls-and-performance.md)。

### 3.4.1 表面类的实现结构与硬约束 ★★

`.glass-card` / `.glass-card-flat` / `.glass-card-danger` / `.floating-sidebar` 共用同一结构：**宿主只画边框 + 圆角 + 阴影，真实底色/毛玻璃画在 `::before`（`z-index: -1`，`border-radius: inherit`）**。这是为了绕开 Chrome「同一元素 backdrop-filter + box-shadow 合成出直角阴影」的 bug。由此派生的硬约束：

| 约束 | 原因 |
|------|------|
| 宿主**禁止** `overflow-hidden`（flat 除外） | 会重新触发直角/截断阴影脏边；裁切放内层 `rounded-[inherit]` 包一层（见 [§04 §4.1.3](./04-page-layout-spec.md)） |
| **禁止**对子元素强制 `position: relative` | 会破坏子级 absolute 装饰层的定位参照（Home 英雄区曾被撑高） |
| 宿主上 `shadow-*` 工具类无效 | 表面类阴影为 `!important` 统一投影，不允许每张卡自定阴影 |
| `ring-*` 依然可用 | 表面类阴影头部透传 `var(--tw-ring-offset-shadow)/var(--tw-ring-shadow)`——改这些 box-shadow 时**必须保留这两项**，否则全站选中态 ring 消失 |
| 覆盖类默认圆角需 `!rounded-*` | 类自带 `border-radius: var(--radius)` 且声明在 utilities 之后 |
| 定位/层级声明必须走 `:where(...)`（零特异性） | 表面类默认 `relative + z-index:0`；若写成普通类声明会压掉 Dialog/Sheet 的 `fixed`/`z-50` 工具类——弹层失去定位、沉到遮罩下面，症状是"点开只剩遮罩没内容" |
| 弹层上的 glass-card 无描边 | `.glass-card[role="dialog"/"alertdialog"]` 已统一 `border: none`——半透明 1px 边框叠在深色遮罩上会混成黑色描边线，弹层靠阴影分层即可。光感 / 液态后面的 `[role=dialog]` 规则会再补回高光描边 |
| 玻璃弹层宿主必须透明 | `DialogContent` / `AlertDialogContent` 加 `glass-card`。光感 / 磨砂 / 液态下宿主 `background: transparent`，质感画在 `::before`。遮罩亮色 `white/80`、暗色 `black/80`（`[data-dialog-overlay]`）。亮色不要用深色压暗，半透明弹层会把暗色吃进去，正文发灰 |
| `glass-card-flat`：无阴影无 blur | 供 overflow 容器内嵌 / 长列表项使用；`overflow-hidden` 安全；`hover:shadow-*` 可用（:hover 特异性更高） |

### 3.4.2 浮层（下拉 / 列表 / Popover）不能用卡片的透明参数 ★★★

浮层族：`[role="menu"]`（DropdownMenu）、`[role="listbox"]`（Select）、`.menu-panel`（PopoverContent）。三套玻璃各给一份 `--overlay-fill` / `--overlay-border` / `--overlay-filter`，在 `index.css`「浮层玻璃」段统一消费。图谱搜索条等 `.glass-float` 用略高的 `--popover` 填充。**SearchableMenu 的 `.searchable-menu-panel` 不走这档高填充**——它和页头描边按钮共用 `--card / --card-opacity` 以及该主题的描边、高光；模糊仍用 `--overlay-blur`。在卡片透明度上再加一截，菜单会变成实心白，和按钮对不上。

**为什么不能复用 `.glass-card` 的数字**——两者取值逻辑相反：

| | 背后是谁 | 透明度 |
|---|---|---|
| `.glass-card` | 自己的内容（内容长在卡片肚子里） | 可以很透（`card / 0.22~0.25`） |
| 浮层 | **别人的内容**（整屏列表 / 时间戳 / ID 这类高对比小字） | 必须高（`0.74~0.82`） |

透一点，背后的行就原样浮上来，和菜单项两行字叠在一起，谁都读不了。两个参数必须同时够，只调一个都还是「看得见字」：

- 低模糊 + 低透明 = 背后的列表原样透出；
- 高模糊 + 低透明 = 一片灰浆，菜单项自己也不干净。

**模糊不许跟 `--card-opacity` 一起缩水。** `--liquid-blur = blur-intensity × card-opacity`，卡片透明度默认 25% → 液态浮层的模糊只剩 3px，等于没糊。浮层走 `--overlay-blur`（`max(20px, blur × 1.6)`）。

**光感 / 液态的 backdrop-filter 性能开关里不要放 `[role=listbox]` / `[role=menu]`。** 那条规则是给「跟着侧栏宽度动画平移的布局表面」用的（每个 input / button / 卡片重采样像素会卡），而 Radix 浮层是 Portal 到 `body` 的 `position: fixed`，侧栏收缩时它不动。把这两项放进去会让所有下拉菜单失去模糊，只剩半透明底 —— 症状和「卡片参数用错」几乎一样，但改透明参数怎么调都没用。

**改浮层后必须开真实页面看一眼**：这类问题在 demo 里尤其容易误判（demo 的初始 state 与后端配置不同，会走不同的 style 分支）。

**`.glass-float` 胶囊是表面，里面的字段控件必须透明。** 全局字段规则（`input` / `select` / `[role=combobox]` / `.ui-select-trigger` / `.ui-field-trigger` 等）是 `@layer base` + `!important` 的涂底+描边，写在调用方的 `bg-transparent` 打不赢它。`index.css` 末尾的 `@layer base` 段已把 `.glass-float` 内的这类触发器统一还原成透明（不含 `[role=listbox]`——选项面板自己要保持涂底）。所以胶囊里直接放 `InputWithDropdown` / Select / Input 即可，材质由胶囊出；**不要**在胶囊里再叠一层字段底色，也不要给触发器补 `bg-background`。

### 3.4.3 给 Button 套玻璃外壳：必须 `variant="ghost"`，不能 `"outline"` ★★★

工具栏里想跟 `TabButtonGroup` 视觉一致的小控件（日历按钮、只读区间条、刷新图标钮），用外壳类 `glass-card-flat tab-segment-row`——`glass-card-flat` 给基础底色，`tab-segment-row` 在光感 / 液态下补顶刃高光与背后模糊。**参考 `AIStatisticsPage.tsx` 的 `rangeControlShellClass`**。

但这类宿主如果是 `<Button>`，**只能用 `variant="ghost"`**：

| variant | 带的头 | 后果 |
|---|---|---|
| `"outline"` | `bg-background` | 命中 `index.css` 里 `[data-style="liquid"] :is(button, a).bg-background:not(.tab-segment-row *)`（那条「页头描边按钮在液态下改成玻璃」的规则），它的 `!important` 描边/内高光跟 `.tab-segment-row` 撞车，**液态下把外壳整个压成透明** |
| `"ghost"` | 无 `bg-background` | 不命中，按外壳自己走，三套主题一致 |

**为什么难一眼归因**：光感主题的 `.tab-segment-row` 自带白描边，`outline` 的 `bg-background` 压不住它 → 光感正常；液态才翻车。只截一张液态图会以为是「液态主题不支持」，实际是宿主变体选错。规则里的 `:not(.tab-segment-row *)` 只排除**后代**、不排除元素自身，所以外壳自己带这个类也照样被接管。

**验收必须三套主题都截**：这类主题分叉只有把 `data-style` 逐一设过去才看得见。demo 里改 `demoMock.ts` 的 `THEME_CONFIG.style` → Chrome 截图 → 记得还原。

### 3.4.4 保存 / 确定用实心主色 ★★

光感、磨砂、液态把 `button.bg-primary` 画成半透明卡片，看起来和线框一样。页头的新建、立即备份继续用这层磨砂。

- 对话框、抽屉、确认框里的主按钮：`index.css` 在 `[role="dialog"]` 和 `[role="alertdialog"]` 上把主色画实。
- 页面上的保存、确定、确认修改、确认变更、更新密码：给按钮加 `button-solid`，跳过磨砂。人格编辑页的保存已经是这个类。
- `AlertDialogAction` 自带 `button-solid`。调用处写了 `bg-destructive` 或 `bg-red-500` 的危险确认仍是红色。
- 取消、刷新、筛选保持 `variant="outline"`。不要把 `button-solid` 写进 `Button` 的 default variant，否则页头主按钮会变成实心。

### 3.4.5 液态折射与边缘色散（Chromium 可选开关）★★

为兼顾流畅度与折射质感，液态玻璃默认以**纯 CSS 贴边高光与色散渐变**渲染；用户可在主题设置中开启「启用真实边缘折射（实验性）」（设备本地偏好 `liquidRefraction`，默认 `false`）以在 Chromium 下启用按元素尺寸生成的 SVG 像素折射：

- **`src/lib/liquidRefraction.ts`**：纯函数按元素尺寸生成位移图（圆角矩形 SDF，斜面内位移沿向内法线、t^1.6 剖面，中心恒 128 中性，默认采样率 `0.25`）。`bezelFor` 把斜面宽钳在短边的 25% / 8~28px，所以地图必须**逐元素尺寸正确**。`fringe` 边带默认关闭（改由 CSS `--lg-fringe` 承担色散边），仅显式传 `{ includeFringe: true }` 时计算。
- **`src/components/ui/LiquidRefraction.tsx`**（挂在 `App.tsx`）：仅 `style === 'liquid' && liquidRefraction && detectChromium()` 时激活，置 `html[data-lg-refraction="on"]`。目标 = 卡片 / 两侧栏 / 分段条 / `.glass-float` / `.searchable-menu-panel` / 独立液态玻璃钮（`.glass-card-flat` 不挂折射，且所有位于玻璃/弹层祖先内的按钮一律跳过）。使用 `IntersectionObserver` 仅对视口内目标挂载滤镜（上限 20），`MutationObserver` 过滤无关属性变动，共享 `ResizeObserver` 160ms 防抖重建、精确尺寸缓存引用计数。滤镜区向右 +256/向下 +64 预留生长余量，动画中长大不会切出空条。
- **一块玻璃只折射一次**：祖先已是目标或平卡/弹层的全部跳过；嵌套卡片与卡片内按钮拿不到 `--lg-refract`，且在 `index.css` 中关闭内部嵌套按钮与平卡的 `backdrop-filter`，避免二次重采样。
- **滤镜图**：单张 `feImage`(尺寸正确的位移图) → 单个 `feDisplacementMap`，色散边直接由 CSS `::after` 贴边环 `--lg-fringe` 呈现，大幅减少 GPU RenderPass。
- **`--lg-refract` 不能写进自定义属性 token**：`var()` 在自定义属性里于**声明处**求值——`--lg-filter` 挂在 `[data-style=liquid]`（html）上，里面的 `var(--lg-refract,)` 在 html 处就解析成空，后代继承的是已解析值，元素内联的 `--lg-refract` 永远到不了。所以每个消费方的 `backdrop-filter` 必须直接写 `var(--lg-refract,) var(--lg-blur-fn) var(--lg-vibrancy)`。**顺序必须 url 在前**：`blur()` 在前时位移图作用在已糊的均匀场上，弯折在数学上不可见；先弯后糊才有透镜边缘。`[data-style=liquid] * { --lg-refract: initial }` 防止继承错位。
- **边缘色散层**：`--lg-fringe` 在 `[data-style="liquid"]` 下始终提供青→品红对角渐变，叠进 `::after` 贴边环（卡片 / 分段条 / 拇指）；未开启或非 Chromium 时停靠侧栏右缘仍保留青色细缝。
- 性能约束与防抖原因见 [§10 P-38](./10-pitfalls-and-performance.md)。

## 3.5 布局背景与 gutter

`AppLayout.tsx` 负责整页背景渲染：

- **solid 模式**：纯色或图片背景。
- **glassmorphism 模式**：毛玻璃 + 渐变/图片背景。

布局外边距（`--layout-gutter`，默认 `1.5rem`）：

- 悬浮侧栏四边 padding 与主内容区共用该变量。
- `.layout-page-inner` 四边始终有 padding：左/右/下 = gutter，顶 = `--layout-page-top`（`.page-fill` 页顶/底改为 gutter）。
- 悬浮桌面下 `.page-fill` 用负 `margin-left` 收回一个 gutter，使中缝 = 侧栏右 gutter（仅 `min-width: 768px` 生效，移动端侧栏是抽屉，不收）。
- 页面根 **禁止** 再写 `p-6`（见 [§04 页面排版](./04-page-layout-spec.md)）。

`backdrop-filter` 是 GPU 密集操作，低端设备性能敏感，**避免在长列表的每一项上叠加毛玻璃**（见 [§10 性能](./10-pitfalls-and-performance.md)）。

光感/液态的默认壁纸用静态 `filter: blur()`（`AppLayout` 的 `frostBlur`），**不要**再铺整屏 `backdrop-filter`，也不要在侧栏动画里把表面的 `backdrop-filter` 改来改去。见 [§10 P-38](./10-pitfalls-and-performance.md)。

## 3.6 响应式设计

- 移动端优先，用 `md:`、`lg:` 断点。
- 表格在移动端用卡片布局替代（`hidden md:block` / `md:hidden` 双布局，见 [§08 页面模式](./08-page-patterns.md)）。
- 表单字段移动端单列、桌面端多列（`grid grid-cols-1 md:grid-cols-2`）。
- 配置类「Label + 控件」网格：窄屏**两列**、桌面三列（`grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 items-start`），
  配 `items-start` 避免同排里矮个子被拉高后行底多出空白。详见 [§04 §4.8](./04-page-layout-spec.md)。

### 3.6.1 移动端侧边栏抽屉必须跟随主题 ★★★

桌面侧栏是 `glass-sidebar` / `floating-sidebar` / `line-sidebar`，但**移动端抽屉是另一套壳**：
`Sidebar` 在 `isMobile` 时渲染成 `Sheet`，而 `SheetContent` 是 Radix `Dialog.Content` → **自带
`role="dialog"`**。全站的通用弹层表面规则（`[data-style] [role="dialog"]`）于是把它当普通弹层处理：
铺一层 `hsl(var(--popover) / 0.6~0.72)` 的**实色** + 自己再糊一次 `backdrop-filter` + 四边描边。

**弹层与侧栏的取值逻辑是相反的**（同 §3.4.2）：

| | 背后是谁 | 透明度 |
|---|---|---|
| 弹层 | 别人的内容（整屏列表 / 小字） | 必须高（0.6~0.72） |
| 侧栏 | 自己的内容（内容长在肚子里） | 可以很透（`--sidebar / --card-opacity`） |

抽屉吃弹层那套 → 「移动端侧边栏永远是块实色板，完全不跟纯色/毛玻璃/光感/液态走」。

修法（`src/components/ui/sidebar.tsx` + `src/index.css`）：

1. **抽屉挂 `.sidebar-drawer` 标记**，把通用弹层表面规则全部排除掉：
   `index.css` 弹层段落的每条表面规则都加 `:not(:where(.sidebar-drawer))`。
   用 `:not(:where(...))` 而不是 `:not(.sidebar-drawer)`：`:where()` 特异性为 0，
   排除抽屉**不会抬高**这些规则自己的特异性 —— 否则会盖掉后面的
   `.glass-card[role="dialog"]` 规则，把弹层玻璃的「只糊一层」又打回两层。
2. **抽屉复用桌面侧栏的表面类**（`glass-sidebar` / `floating-sidebar` / `line-sidebar`），
   底色与毛玻璃继续由 `::before` 画（和桌面同一套结构），主题自然跟随，PC 侧零影响。
   `solid` 也用表面类（走 `[data-style="solid"] .glass-sidebar::before` 的实色 `--sidebar`），
   **不要**再给抽屉单独写一条 `::before { display: none }`。
3. 抽屉是贴边浮层：`border-radius` 归零、只留右边缘描边（悬浮布局去掉上/左/下三边）；
   `line` 布局的抽屉要 `hsl(var(--background) / 0.92)` 底色（全透明会让菜单字直接叠在内容上），
   这条选择器必须带 `[data-mobile="true"]`，否则压不过桌面规则
   `[data-style="solid"] .line-sidebar`（整块透明）。

选择器带 `[data-mobile="true"]` 是为了拿到足够特异性压过 `.fixed` / `.glass-sidebar` 等工具类，
不依赖 Tailwind `@layer` 的顺序。

> **验收**：改完必须开真实页面，把 `data-style` 逐个设成 solid / glassmorphism / luminous / liquid
> 截一遍移动端抽屉，确认背景各不相同（跟随主题）。只看桌面不算数。

## 3.7 插件 iframe 跟随 Hub 主题

`PluginViewPage` 把当前 `mode` / `style` / CSS 变量 `postMessage` 给插件页（`gshub:theme`），切主题 **不重载** iframe。协议与变量名见 Core 插件 SKILL §22.3.1、`src/lib/pluginPage.ts` 的 `buildHubThemeMessage`。

## 3.8 主题相关修改入口

- 改颜色预设 → `ThemeContext.tsx`
- 改 Tailwind 颜色映射 → `tailwind.config.ts`
