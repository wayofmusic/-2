# SpeechPro Design System

基于 **Material 3**、**Fluent 2**、**TDesign** 最佳实践的设计令牌系统。

## 📐 设计原则

1. **Token优先** - 使用语义化令牌，而非硬编码值
2. **一致性** - 所有组件共享同一套视觉语言
3. **可访问性** - WCAG 2.2 AA级标准内建
4. **可维护性** - 三层架构支持主题切换与品牌定制

## 🎨 Token 架构

```
design-tokens.wxss (导入到 app.wxss)
│
├── Layer 1: Primitive Tokens (基础令牌)
│   └── 原始设计值：颜色、间距、字号
│
├── Layer 2: Semantic Tokens (语义令牌)
│   └── 用途导向：color-bg-card, spacing-page
│
└── Layer 3: Component Tokens (组件令牌)
    └── 组件专用：button-height, card-radius
```

## 🚀 快速开始

### 1. 导入 Token 文件

在 `app.wxss` 顶部添加：

```css
@import "styles/design-tokens.wxss";
```

### 2. 使用语义令牌

❌ **错误写法（硬编码）：**
```css
.button {
  background-color: #daa520;
  padding: 32rpx;
  border-radius: 16rpx;
}
```

✅ **正确写法（使用 Token）：**
```css
.button {
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-primary-hover) 100%);
  padding: var(--spacing-card);
  border-radius: var(--button-radius);
}
```

## 📦 常用 Token 速查

### 颜色

| Token | 用途 | 示例 |
|-------|------|------|
| `--color-primary` | 品牌主色 | 按钮、强调元素 |
| `--color-bg-card` | 卡片背景 | 表单卡片、对话气泡 |
| `--color-bg-input` | 输入框背景 | 文本框、选择器 |
| `--color-text-primary` | 主要文字 | 标题、正文 |
| `--color-text-secondary` | 次要文字 | 提示、说明 |
| `--color-border-focus` | 焦点边框 | 输入框焦点状态 |

### 间距

| Token | 值 | 用途 |
|-------|-----|------|
| `--spacing-page` | 40rpx | 页面左右边距 |
| `--spacing-card` | 32rpx | 卡片内边距 |
| `--spacing-stack` | 40rpx | 卡片之间垂直间距 |
| `--spacing-inline` | 16rpx | 标签与输入框间距 |

### 组件

| Token | 值 | 用途 |
|-------|-----|------|
| `--button-height` | 96rpx | 标准按钮高度 |
| `--input-height` | 88rpx | 标准输入框高度 |
| `--card-radius` | 16rpx | 卡片圆角 |
| `--card-shadow` | 0 2rpx 12rpx... | 卡片阴影 |

## 🌗 暗色模式

暗色模式通过覆盖语义令牌自动生效：

```html
<view class="container {{themeClass}}">
  <!-- 内容会自动适配浅色/深色模式 -->
</view>
```

系统会自动切换：
- `--color-bg-card`: #ffffff → #242018
- `--color-text-primary`: #15120b → #f5efe3
- 等等...

## ✅ 无障碍性

### 对比度要求 (WCAG 2.2)

- **正文文字** vs 背景：≥ 4.5:1 (AA级)
- **大号文字** (≥24rpx) vs 背景：≥ 3:1
- **UI组件** vs 背景：≥ 3:1

### 最小触控目标

所有可点击元素：≥ 44×44 rpx

```css
/* 使用辅助类 */
<button class="touch-target">点击</button>
```

### 焦点可见性

```css
/* 为交互元素添加焦点样式 */
.my-button {
  /* ... */
}

.my-button:focus-visible {
  outline: 2rpx solid var(--color-border-focus);
  outline-offset: 2rpx;
}
```

## 🔧 迁移指南

### Step 1: 识别硬编码值

搜索项目中的：
- 颜色：`#daa520`, `#ffffff`, `#15120b`
- 间距：`padding: 32rpx`, `margin: 40rpx`
- 字号：`font-size: 28rpx`

### Step 2: 替换为 Token

| 硬编码 | Token |
|--------|-------|
| `#daa520` | `var(--color-primary)` |
| `#ffffff` | `var(--color-bg-card)` |
| `padding: 32rpx` | `padding: var(--spacing-card)` |
| `font-size: 28rpx` | `font-size: var(--font-size-base)` |

### Step 3: 验证暗色模式

切换 `themeClass` 确保所有颜色正确切换。

## 📝 最佳实践

### ✅ 推荐

```css
/* 使用语义令牌 */
.card {
  background-color: var(--color-bg-card);
  padding: var(--spacing-card);
  border-radius: var(--card-radius);
  box-shadow: var(--card-shadow);
}

/* 使用组件令牌 */
.primary-button {
  height: var(--button-height);
  border-radius: var(--button-radius);
}
```

### ❌ 避免

```css
/* 不要直接使用基础令牌 */
.card {
  background-color: var(--color-beige-50); /* ❌ */
  padding: var(--spacing-lg);              /* ❌ */
}

/* 应该使用语义令牌 */
.card {
  background-color: var(--color-bg-elevated); /* ✅ */
  padding: var(--spacing-card);               /* ✅ */
}
```

## 🎯 下一步

1. **Week 1**: 重构现有页面使用 Token 系统
2. **Week 2**: 完成无障碍性检查与修复
3. **Week 3**: 建立组件库文档
4. **Week 4**: 设计—开发走查

## 📚 参考资料

- [Material Design 3 - Design Tokens](https://m3.material.io/foundations/design-tokens)
- [Fluent 2 - Design Tokens](https://fluent2.microsoft.design/)
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- [TDesign - 设计资源](https://tdesign.tencent.com/)
