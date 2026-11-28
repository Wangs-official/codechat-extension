# 贡献指南（Contributing）

感谢你愿意参与 CodeChat。提交之前，请先读完本文件。

## 提交前必读

### 1. 不要提交用户数据或密钥

以下路径/文件**永远不能**出现在提交里（`.gitignore` 已处理，但请自行确认）：

```
codemao_data/        # 用户数据、消息、映射
*.pem                # 证书/私钥
*secret*             # 任何密钥文件
auth_secret.json     # 服务器签名密钥
*.zip  *.crx         # 发布产物
```

提交前自查：

```bash
git status
git diff --cached | grep -iE "secret|password|passwd|token|pem|private key"
```

### 2. 不要新增「服务器代持用户凭证」的代码

本项目已明确：**PICKCAT 凭证不离开浏览器**；编程猫 cookie 仅在单次请求内存中使用，不落盘。
任何会扩大「数据出浏览器范围」的改动，请在 PR 描述中单独标注并说明必要性。

### 3. 保持零构建

`extension/` 下的代码必须能直接被 Chrome 以「加载已解压的扩展程序」方式运行：
不要引入需要打包/编译的依赖（webpack、tsc 等）。

## 开发流程

```bash
# 1. 语法检查（提交前必做）
node --check extension/background.js
node --check extension/content.js
node --check site/codemao-server.js

# 2. 加载测试
# chrome://extensions → 开发者模式 → 加载已解压的扩展程序 → extension/
# 修改后点扩展卡片「刷新」，目标页面 Ctrl+F5

# 3. 服务端本地起
node site/codemao-server.js    # 默认 3003
```

## 代码风格

- 扩展侧：ES5/ES6 混用，注意 Chrome 最低版本（MV3 要求 Chrome 88+）
- 服务端：CommonJS，单文件组织，函数以 `_cc` 前缀区分 CodeChat 层
- 缩进 4 空格；字符串优先单引号（与现有代码保持一致）
- 重要逻辑请在注释中写**为什么**，而不是**做了什么**

## Commit 信息

```
<type>(<scope>): <简述>

<body：原因、影响面、验证方式>
```

`type`：`feat` / `fix` / `docs` / `refactor` / `perf` / `chore`
`scope` 示例：`pickcat`、`shequ`、`security`、`privacy`、`build`

## Pull Request

1. 从 `main` 切分支：`feat/xxx`、`fix/xxx`
2. 一个 PR 只做一件事
3. 描述中写清：**改了什么 / 为什么 / 怎么验证**
4. 涉及 UI 的，附修改前后截图
5. 涉及安全的，先读 [SECURITY.md](SECURITY.md)，不要公开细节

## 报告 Bug

Issue 请包含：
- 复现步骤（尽量最小化）
- 期望结果 / 实际结果
- 浏览器版本、扩展版本（设置页可见）
- 相关控制台报错（**请先删除其中可能含 cookie/token 的内容**）

## 安全漏洞

**不要**提公开 Issue，请发 `safety@codechat.codemao.64mowan.top`。
