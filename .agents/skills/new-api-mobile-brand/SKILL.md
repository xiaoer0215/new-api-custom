---
name: new-api-mobile-brand
description: 修复或检查 new-api 控制台手机端 Logo 在顶栏和侧栏抽屉之间的位置，以及桌面折叠时的品牌显示。
---

从控制台布局的 Header 和 AppSidebar 入手。两者共享 SidebarProvider，使用 useSidebar().isMobile 判断布局，桌面折叠状态 state 只决定桌面品牌的展示形式。公开页面使用独立的 PublicHeader。

手机端让菜单按钮留在顶栏。把 SystemBrand 放在抽屉标题行的起始侧，关闭按钮放在末端。复用 inline 变体可沿用站点配置的 Logo、暗色资源及返回首页链接。SidebarHeader 默认纵向排列，标题行需要显式使用 flex-row。检查 navigation.css 的手机媒体规则，以免首次渲染短暂显示顶栏 Logo。

回归检查覆盖手机抽屉关闭、展开和再次关闭，以及桌面断点处的顶栏品牌。现有用例位于 web/src/components/layout/components/__tests__/console-brand.test.tsx，可在 web 目录运行 bun run test console-brand。
