# 登录页 SVG 多语言配置（版本 1）

入口：`/system-settings/site/auth-artwork`。登录、注册、找回密码、重置密码确认页共用 `ConceptAuthLayout` 和 `AuthArtwork`。

后台只提供启用开关、统一 SVG 源码、回退语言、预览语言和编写说明。不再提供顶部标语、主标题、强调文字、描述、徽标、侧边文字、底部标语、品牌名称的独立自定义输入。以上文字及翻译均由 SVG 作者编写。

## 关联代码

```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 740 960" preserveAspectRatio="xMidYMin slice">
  <rect width="740" height="960" fill="#F7F3EC"/>
  <switch>
    <g systemLanguage="en"><text x="48" y="220">Welcome</text></g>
    <g systemLanguage="zh-CN,zhCN"><text x="48" y="220">欢迎</text></g>
    <g systemLanguage="zh-TW,zhTW"><text x="48" y="220">歡迎</text></g>
    <g systemLanguage="fr"><text x="48" y="220">Bienvenue</text></g>
    <g systemLanguage="ru"><text x="48" y="220">Добро пожаловать</text></g>
    <g systemLanguage="ja"><text x="48" y="220">ようこそ</text></g>
    <g systemLanguage="vi"><text x="48" y="220">Chào mừng</text></g>
    <g><text x="48" y="220">Welcome</text></g>
  </switch>
</svg>
```

一个 switch 表示一处文案区域，也可将所有文案放进每个 g。未指定语言的兜底分支放最后。支持嵌套 switch、逗号分隔语言代码、zhCN/zhTW 和中文地区/文字体系别名。zh 代表通用中文；具体中文分支请放在通用中文前。fr 可匹配 fr-FR，en 可匹配 en-US。

`AuthArtwork` 将实时 `i18n.language` 传入 `svgImageSource(source, language, fallbackLanguage)`，该函数在生成图片前选择“系统语言 → 配置的回退语言 → 无 systemLanguage 分支”，移除其他分支，并将 switch 转为保留属性的 g，避免图片再按浏览器语言选一次。都不存在时该区域留空。翻译不是自动生成，必须写在 SVG 内。后台预览语言只影响预览，不修改源码或访问者语言。

自定义 SVG 从左栏左上角开始铺满，以 cover 等比覆盖、center top 顶部对齐，不下移、不缩小、不添加顶部覆盖条，也不执行指针位移。以 740×960 画布为基准，作者须保持 y=0..144 只有纯底色，文字与装饰放在该区域下方。系统 Logo 独立叠加，不在 SVG 内重复绘制。其他宽高比允许边缘裁切，需实测重要文字和 Logo 安全区。移动端隐藏视觉区域。自定义 SVG 不叠加系统文案或旧版的八项文案。后台自定义预览采用 740:960 画布与相同覆盖方式。

后台的“交给 AI 的设计说明”提供完整中文提示词及一键复制，包含七语示例、接口、版式、安全限制和维护规则。权威文本在 `web/src/features/system-settings/site/auth-artwork-design-brief.ts`。按钮文案支持系统七语；复制内容按站点要求保持中文，设计交付必须包含七语。复制失败可在只读文本框中全选手动复制，复制不会提交表单或覆盖 SVG。

## 存储与兼容

数据库选项 `AuthArtworkConfig` 是 `version: 1` JSON。通过管理员选项接口及 `UpdateOptionsBulk` 事务持久化；`/api/status` 通过 `auth_artwork_config` 下发。保存后刷新 status 缓存，无须重编译。

现用字段：enabled、svg、defaultLanguage。旧版 showText 与 locales 保留解析和保存兼容，不显示对应编辑器；有统一 SVG 时它优先于旧语言 SVG。统一 SVG 为空时仍可读取旧语言 SVG（当前语言 → 回退语言）；没有可用 SVG 时使用原图形。不自动覆盖或删除旧数据库内容。

SVG 经 XML/DOM 校验和 DOMPurify 清理，以隔离的 data URL 图片显示，不插入登录 DOM。禁用 script、事件、foreignObject、style 元素、外部 href 和内嵌动画。单份 SVG 最大 256 KiB，配置总计 1 MiB。升级前备份选项及数据库，保留版本兼容，不用默认值覆盖配置。

回归：系统语言与浏览器语言不同、七语切换、中文别名、缺少翻译及嵌套分支、危险 SVG、Logo 安全区、预览不改草稿、保存失败保留输入，以及登录/注册/密码找回交互。

