/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
// Chinese copyable design brief requested by the site operator; SVG supports seven languages.
export const AUTH_ARTWORK_DESIGN_BRIEF = `# 登录页左栏 SVG：可直接交给其他 AI 的设计说明

## 以下整段可直接复制给设计 AI

请为我的 **new-api 定制版系统**设计一套登录、注册、找回密码页面共用的左侧 SVG 视觉。只交付一个完整、可直接粘贴的 SVG 文件，不修改网站代码，不设计导航栏或右侧表单。

### 画面与 Logo 留白

- 风格为明亮、有细节的商业产品视觉。用 SVG 路径、几何、渐变和适度阴影完成，避免把文字堆在小卡片里。
- 画布为 \`viewBox="0 0 740 960"\`，设置 \`preserveAspectRatio="xMidYMin slice"\`。背景从左上角一直延伸到右下角，覆盖整个左栏。
- **顶部整条 \`x=0..740, y=0..144\` 必须只有统一纯底色。** 不放文字、线条、圆环、光晕、纹理、点阵或任何装饰；阴影和滤镜也不能渗进此区域。
- 系统自己的 Logo 由页面独立叠加在左上角。不要在 SVG 中重复画 Logo、添加 Logo 占位框或写“Your logo”；不要读取 favicon 或外部 Logo。
- Logo 留白是“SVG 内部的内容留白”，背景仍然铺满。不能给整张图增加顶部外边距、下移整张图、使用 contain 缩小全图，或用白色遮罩掩盖放错位置的内容。
- 主要文字建议放在 \`x=48..692\`、\`y>=160\`。长语言可单独调字号和分行，不能压在图案上或超出画布。
- 宿主满幅展示约定是顶部对齐、等比覆盖左栏。不同宽高比会裁切，重要文案须留足内边距。不要宣称一个固定 SVG 可以在所有宽高比中既完全不裁切又等比铺满。
- 宿主左栏在小屏手机上隐藏；独立预览可以单独显示 SVG 以检查图形。

### 多语言必须写在 SVG 内

我的系统不是根据浏览器语言直接显示 SVG，而是按 **系统当前的 \`i18n.language\`** 选取 SVG 文案。请一次写全七种语言的所有可见文案，并给出完整英文兜底分支。

| 界面语言 | 系统语言值 | SVG 的 systemLanguage |
| --- | --- | --- |
| English | \`en\` | \`en\` |
| 简体中文 | \`zhCN\` | \`zh-CN,zhCN,zh-Hans\` |
| 繁體中文 | \`zhTW\` | \`zh-TW,zhTW,zh-Hant\` |
| Français | \`fr\` | \`fr\` |
| Русский | \`ru\` | \`ru\` |
| 日本語 | \`ja\` | \`ja\` |
| Tiếng Việt | \`vi\` | \`vi\` |

使用原生 \`<switch>\` 和 \`systemLanguage\`。公共图形只画一次；不同语言的文字放在各自的 \`<g>\` 分支中。可以一个 switch 包含全部文案，也可以每块文案单独一个 switch。每个 switch 都要覆盖全部七语并有一个没有 systemLanguage 的英文兜底分支。

下面是**有效的语言关联写法**，仅演示接口，不是最终视觉设计。最终 SVG 要包含完整设计和全部文案：

\`\`\`xml
<svg xmlns="http://www.w3.org/2000/svg"
     width="740" height="960" viewBox="0 0 740 960"
     preserveAspectRatio="xMidYMin slice">
  <rect width="740" height="960" fill="#F7F3EC"/>
  <!-- y=0..144 只有背景，留给系统独立显示的 Logo。 -->
  <switch>
    <g systemLanguage="en">
      <text x="48" y="230" font-size="42" fill="#25343B">A world of possibilities.</text>
    </g>
    <g systemLanguage="zh-CN,zhCN,zh-Hans">
      <text x="48" y="230" font-size="42" fill="#25343B">开启更多可能。</text>
    </g>
    <g systemLanguage="zh-TW,zhTW,zh-Hant">
      <text x="48" y="230" font-size="42" fill="#25343B">開啟更多可能。</text>
    </g>
    <g systemLanguage="fr">
      <text x="48" y="230" font-size="36" fill="#25343B">Un monde de possibilités.</text>
    </g>
    <g systemLanguage="ru">
      <text x="48" y="230" font-size="36" fill="#25343B">Мир возможностей.</text>
    </g>
    <g systemLanguage="ja">
      <text x="48" y="230" font-size="38" fill="#25343B">新しい可能性を、その先へ。</text>
    </g>
    <g systemLanguage="vi">
      <text x="48" y="230" font-size="34" fill="#25343B">Một thế giới đầy tiềm năng.</text>
    </g>
    <g>
      <text x="48" y="230" font-size="42" fill="#25343B">A world of possibilities.</text>
    </g>
  </switch>
</svg>
\`\`\`

顶部标语、主标题、强调文字、描述、图形上的文字、侧边文字、底部文案都遵守上述规则。品牌专名按需保留原名。不能只翻译主标题，也不要添加八个后台文案字段。

### 我的系统如何关联

后台粘贴位置：

\`/system-settings/site/auth-artwork\` → \`Shared SVG source\`（统一 SVG 源码）。

实际配置为数据库选项 \`AuthArtworkConfig\`，本设计使用公共 \`svg\` 字段；\`defaultLanguage\` 是未匹配到语言时的回退语言。

实际处理函数：

\`\`\`ts
// web/src/features/auth/components/auth-artwork-config.ts
svgImageSource(
  source: string,
  language = 'en',
  fallbackLanguage = 'en'
): string
\`\`\`

实际调用关系：

\`\`\`text
用户切换系统界面语言
    → i18n.language 更新
    → auth-artwork.tsx 重新计算 SVG 图片
    → svgImageSource(content.svg, language, config.defaultLanguage)
    → 解析每个 switch，保留匹配语言的分支
    → 安全清理，生成 data:image/svg+xml
    → 登录页左栏显示对应语言
\`\`\`

语言选择顺序：当前语言精确匹配 → 当前语言的通用标签匹配（如 en-US 匹配 en）→ 配置的回退语言 → 没有 systemLanguage 的默认分支。简繁中文的系统别名由宿主规范化。

SVG 里无需调用 React、API、i18next 或 DOM，也不要使用 \`{{t(...)}}\`、\`data-i18n\`、JavaScript 监听或读取 localStorage；当前协议不解析这些写法。系统只选择已有翻译，不会自动翻译你遗漏的内容。

直接双击 SVG 时，浏览器可能按自己的语言选择分支；要验证“跟随系统语言”，应在后台预览语言选择器或提供的独立 HTML 中测试。

### 文件兼容要求

- 交付完整 UTF-8 SVG 源码，包含根节点、七语翻译、公共图形、渐变定义和英文兜底。单文件小于 256 KiB。
- 使用 \`text\`、\`tspan\` 保留可编辑文字；不要把文案全部转为路径。
- 字体使用常见系统字体及回退。不能依赖本地文件、外链图片、在线字体或 CDN。
- 不含 \`script\`、\`foreignObject\`、\`style\` 标签、\`set\`、事件属性、DOCTYPE 或外部资源引用。
- 颜色、字号、字体、透明度、描边等用 SVG 展示属性设置。渐变、滤镜、裁切等使用当前文件内的 \`url(#id)\`。
- 如需动画，可用 \`animate\` 改变透明度、颜色或几何属性，用 \`animateTransform\` 变换，或用 \`animateMotion\` 设置路径。动画只作用于父图形，不引用外部资源。
- 不更改系统设置、不改服务器、不写登录逻辑；只交付设计和简短的使用说明。
- 交付前检查：七语完整，长句不溢出；满幅背景；顶部没有任何图文或滤镜污染；Logo 不重复绘制；文件可解析且符合限制。

## 复制内容到此结束

---

## 后续开发与升级规则

1. 后台入口：\`/system-settings/site/auth-artwork\`。本说明应随接口变化同步更新，保持可直接复制给设计 AI。
2. 共享布局样式：\`web/src/styles/auth-concept.css\`。自定义图覆盖整个左栏，顶部对齐，\`object-fit: cover\`、\`object-position: center top\`。禁止恢复整图下移 112px、顶部覆盖条或 contain 缩小。
3. 登录、注册、找回密码、重置密码确认页共用 \`ConceptAuthLayout\` 和 \`AuthArtwork\`。Logo 继续使用系统品牌设置，在图像上方独立显示。SVG 作者须留出 Logo 后方的纯底色区域。
4. 宿主左栏宽 W、高 H，SVG 为 740×960 时，覆盖比例为 \`s=max(W/740,H/960)\`。顶部安全区对应 \`144*s\` CSS 像素；水平居中偏移为 \`(W-740*s)/2\`，垂直偏移为 0。应结合真实 Logo 尺寸和屏幕宽高比检查遮挡和裁切，不以缩小全图掩盖问题。
5. 保留 SVG 校验与隔离、实时系统语言联动、回退分支、手机隐藏视觉区和共用布局。后台预览也采用顶部对齐覆盖；标准预览画布为 740:960，不叠加演示 Logo。
6. 保存前后验证七语切换、长句、不同桌面宽高比、Logo 安全区和移动端。复制本说明、复制示例或切换预览语言不能自动保存或覆盖用户 SVG。
7. \`AuthArtworkConfig\` 继续使用版本 1，保留旧配置字段的兼容读取。升级前备份选项和数据库，不清空旧配置，不用内置设计覆盖用户 SVG。
`
