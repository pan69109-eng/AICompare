# AICompare - 多AI平台对比助手

一个Chrome插件，可以同时向多个AI平台提问并自动整合对比回答。

## ✨ 功能特点

- 🚀 **多平台并行查询** - 同时向ChatGPT、Gemini、Grok、DeepSeek提问
- 🤖 **智能整合分析** - 使用mimo API作为裁判LLM进行智能整合
- 💾 **持久化存储** - 结果保存在本地，Popup关闭后重新打开仍可查看
- 🔄 **标签页复用** - 自动复用已打开的AI平台标签页
- 🎨 **简洁美观界面** - 现代化UI设计，支持响应式布局

## 📸 截图

![AICompare界面](screenshots/screenshot.png)

## 🚀 快速开始

### 1. 安装插件

1. 下载或克隆本项目到本地
   ```bash
   git clone https://github.com/pan69109-eng/AICompare.git
   ```

2. 打开Chrome浏览器，访问 `chrome://extensions/`

3. 开启右上角的 **"开发者模式"**

4. 点击 **"加载已解压的扩展程序"**

5. 选择 `AICompare` 文件夹

6. 插件安装完成！

### 2. 配置API Key

1. 点击Chrome工具栏中的插件图标

2. 点击 **"⚙️ 设置"** 按钮

3. 输入你的 [mimo API Key](https://platform.xiaomimimo.com/console/balance)

4. 选择API端点：
   - 按量付费: `https://api.xiaomimimo.com/v1/chat/completions`
   - Token Plan: `https://token-plan-cn.xiaomimimo.com/v1/chat/completions`

5. 选择模型（推荐 `mimo-v2.5-pro`）

6. 点击 **"保存设置"**

7. 点击 **"测试连接"** 验证配置

### 3. 使用插件

1. 确保已在Chrome中登录各AI平台：
   - [ChatGPT](https://chatgpt.com/)
   - [Gemini](https://gemini.google.com/app?hl=zh)
   - [Grok](https://grok.com/)
   - [DeepSeek](https://chat.deepseek.com/)

2. 点击Chrome工具栏中的插件图标

3. 输入你的问题

4. 选择要查询的平台

5. 点击 **"🚀 开始对比"**

6. 等待各平台回答完成

7. 查看对比结果和整合分析报告

## 📁 项目结构

```
AICompare/
├── manifest.json              # Chrome插件配置文件
├── background/
│   └── background.js          # 后台脚本（任务调度、API调用）
├── content/
│   ├── chatgpt.js             # ChatGPT页面操作脚本
│   ├── gemini.js              # Gemini页面操作脚本
│   ├── grok.js                # Grok页面操作脚本
│   └── deepseek.js            # DeepSeek页面操作脚本
├── popup/
│   ├── popup.html             # 弹出窗口界面
│   ├── popup.css              # 样式文件
│   └── popup.js               # 弹出窗口逻辑
├── options/
│   ├── options.html           # 设置页面
│   └── options.js             # 设置页面逻辑
├── icons/                     # 插件图标
├── generate-icons.html        # 图标生成工具
├── .gitignore                 # Git忽略文件
└── README.md                  # 项目说明文档
```

## 🔧 技术架构

```
┌─────────────────────────────────────────────────────────────┐
│                      Chrome 插件                            │
│  ┌─────────────────────────────────────────────────────┐   │
│  │              Popup (弹出窗口)                        │   │
│  │  - 输入问题、选择平台、展示结果                      │   │
│  └─────────────────────────────────────────────────────┘   │
│                          │                                  │
│                    chrome.runtime                            │
│                    .sendMessage()                            │
│                          ▼                                  │
│  ┌─────────────────────────────────────────────────────┐   │
│  │              Background Script                       │   │
│  │  - 任务调度、标签页管理、mimo API调用               │   │
│  └─────────────────────────────────────────────────────┘   │
│                          │                                  │
│                    chrome.tabs                              │
│                    .sendMessage()                            │
│                          │                                  │
│    ┌─────────────────────┼─────────────────────┐           │
│    ▼                     ▼                     ▼           │
│ ┌─────────┐        ┌─────────┐        ┌─────────┐        │
│ │Content  │        │Content  │        │Content  │        │
│ │Script   │        │Script   │        │Script   │        │
│ │(ChatGPT)│        │(Gemini) │        │(Grok)   │        │
│ └─────────┘        └─────────┘        └─────────┘        │
└─────────────────────────────────────────────────────────────┘
```

## ⚙️ 配置说明

### mimo API配置

| 配置项 | 说明 | 默认值 |
|--------|------|--------|
| API Key | mimo平台的API密钥 | 无（必填） |
| API端点 | API调用地址 | `https://api.xiaomimimo.com/v1/chat/completions` |
| 模型 | 使用的模型名称 | `mimo-v2.5-pro` |

### 支持的AI平台

| 平台 | 状态 | 说明 |
|------|------|------|
| ChatGPT | ✅ 支持 | 需要登录 |
| Gemini | ✅ 支持 | 需要登录 |
| Grok | ✅ 支持 | 需要登录 |
| DeepSeek | ✅ 支持 | 需要登录 |

## ⚠️ 注意事项

1. **登录状态**：各AI平台需要在Chrome中保持登录状态
2. **首次使用**：首次使用时需要手动登录各平台
3. **API额度**：每次对比会消耗mimo API额度
4. **速率限制**：避免频繁调用，各平台可能有使用限制
5. **隐私安全**：所有数据本地处理，不会上传到第三方服务器

## 🐛 常见问题

### Q: 为什么某些平台没有获取到回答？

A: 可能的原因：
- 平台未登录
- 页面结构变化导致选择器失效
- 网络问题
- 平台有速率限制

### Q: 如何更新选择器？

A: 如果某个平台的DOM结构变化，需要更新对应的Content Script文件中的选择器配置。

### Q: API调用失败怎么办？

A: 检查：
- API Key是否正确
- API端点是否正确
- 网络连接是否正常
- API额度是否充足

### Q: 插件无法加载怎么办？

A: 确保：
- 已开启Chrome开发者模式
- 选择的是整个插件文件夹
- 文件夹中包含manifest.json文件

## 📝 更新日志

### v1.0.0 (2026-06-24)
- 🎉 初始版本发布
- ✨ 支持ChatGPT、Gemini、Grok、DeepSeek四个平台
- ✨ mimo API智能整合分析
- ✨ 持久化存储任务状态
- ✨ 标签页复用功能
- ✨ 响应式界面设计

## 📄 许可证

MIT License - 详见 [LICENSE](LICENSE) 文件

## 🔗 相关链接

- [mimo API文档](https://mimo.mi.com/docs/zh-CN/quick-start/summary/first-api-call)
- [mimo控制台](https://platform.xiaomimimo.com/console/balance)
- [Chrome Extension开发文档](https://developer.chrome.com/docs/extensions/)

## 🤝 贡献

欢迎提交Issue和Pull Request！

1. Fork本项目
2. 创建你的特性分支 (`git checkout -b feature/AmazingFeature`)
3. 提交你的修改 (`git commit -m 'Add some AmazingFeature'`)
4. 推送到分支 (`git push origin feature/AmazingFeature`)
5. 打开一个Pull Request

## 📧 联系方式

如有问题或建议，请通过GitHub Issues联系我们。

---

**享受使用AICompare！** 🎉
