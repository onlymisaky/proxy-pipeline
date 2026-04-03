# Proxy Pipeline

一个基于 `Fastify + @fastify/reply-from` 的可编程代理服务。

它不是单纯的透明代理，而是一个可以在请求和响应链路里插入自定义逻辑的代理内核。

## 1. 功能

当前支持的核心能力：

- 将 `localhost:3000/*` 转发到指定上游地址的同路径
- 请求发往上游前，读取和修改方法、路径、查询参数、请求头、请求体
- 按响应模式选择“整包处理”或“流式处理”
- 在缓冲模式下改写完整响应的状态码、Header、Body
- 在流式模式下透传、观察或改写响应流
- 支持在 `buffer` 或 `stream` 模式下处理 `text/event-stream`（SSE）响应
- 使用 `createSseTransform` 逐条解析、过滤和改写 SSE 事件
- 暴露统一的错误处理 hook

适合的场景：

- 给第三方站点或接口加一层本地代理
- 在请求发出前补充鉴权、签名、Header
- 在响应返回前做脱敏、包装、日志记录、调试输出
- 按路径或条件对部分接口做深度改写
- 对 SSE 或其他流式响应做透传或流式改写

## 2. 用法

### 安装依赖

```bash
npm install
```

### 启动服务

```bash
npm run dev
```

默认会监听 `3000`，并转发到默认上游 `https://www.baidu.com/`。

如果要显式指定端口和上游地址：

```bash
npm run dev -- --port 3000 --upstream https://a.com
```

### 最小启动示例

```ts
import { createProxyServer } from './src/proxy/create-proxy-server.ts';

const server = createProxyServer({
  upstream: 'https://a.com',
});

await server.listen({ port: 3000, host: '0.0.0.0' });
```

## 3. API

### 核心入口

```ts
createProxyServer({
  upstream,
  responseMode,
  hooks,
});
```

### 顶层配置

```ts
responseMode?: (context) => 'buffer' | 'stream' | Promise<'buffer' | 'stream'>;
```

`responseMode` 不是事件回调，而是“模式选择器”。

它的职责只有一个：决定这次响应应该走哪条处理路径。

- 返回 `'buffer'`
  - 先把上游响应完整读入内存
  - 然后执行 `transformResponse`
- 返回 `'stream'`
  - 不读取完整 body
  - 直接执行 `transformResponseStream`

默认规则：

- 未配置 `responseMode` 时，所有响应默认按 `stream` 处理
- `responseMode` 是唯一决定响应形式的配置

### Hooks

```ts
hooks: {
  beforeRequest?: (context) => void | Promise<void>;
  transformResponse?: (context) => void | Promise<void>;
  transformResponseStream?: (context, stream) => Readable | Promise<Readable>;
  onProxyError?: (context) => void | Promise<void>;
}
```

#### `beforeRequest`

请求发往上游前执行。

适合做：

- 改 method / path / queryString
- 改请求头
- 改请求体

#### `transformResponse`

只在 `buffer` 模式下执行。

只配置这个 hook 不会让响应自动进入 `buffer`。
如果你想处理完整响应，必须显式配置 `responseMode` 返回 `'buffer'`。

这时 `context.response.body` 一定是 `Buffer`，并且还提供了两个辅助方法：

- `context.response.text()`
- `context.response.json<T>()`

适合做：

- 读取完整 JSON
- 根据业务字段改返回结果
- 改写状态码、Header、Body
- 聚合会自然结束的 SSE 或其它流，再统一返回给客户端

不适合做：

- 任意长连接流
- 边读边转发的内容改写

#### `transformResponseStream`

只在 `stream` 模式下执行。

这时：

- `context.response.body` 不可用
- 你拿到的是上游原始流
- 需要返回最终发送给客户端的流

适合做：

- 普通流透传
- 包一层 `Transform` 做边读边改
- 配合 `createSseTransform` 改 SSE 事件

不适合做：

- 依赖完整 body 的 JSON 改写

### 响应上下文字段

常用字段：

- `context.request.method`
- `context.request.path`
- `context.request.queryString`
- `context.request.headers`
- `context.request.body`
- `context.response.statusCode`
- `context.response.headers`
- `context.response.mode`
- `context.response.isSse`

其中：

- `context.response.mode` 为 `'buffer' | 'stream'`
- `context.response.isSse` 表示当前响应是否为 `text/event-stream`

补充一点：

- `buffer` 表示“先把上游响应完整读完，再返回”
- `stream` 表示“保持流式返回”
- 这个区别和上游是不是 JSON、SSE、下载流没有直接关系，关键只在于你想不想等待完整结束

## 4. 如何选择 Buffer 还是 Stream

这是最重要的使用说明。

### 总原则

- 如果“响应的意义在最终结果”，优先 `buffer`
- 如果“响应的意义在传输过程”，优先 `stream`

### 常见完整响应在不同模式下的表现

这里指 `application/json`、`text/plain`、`text/html` 这类天然适合一次性返回的内容。

`buffer`：

- 代理会把上游响应完整读完
- 然后执行 `transformResponse`
- 你可以读取 `response.body` / `response.text()` / `response.json()`
- 最适合改 JSON 结构、替换文本、统一包装返回值

`stream`：

- 代理不会等完整 body
- 会直接流式转发给客户端
- 如果配置了 `transformResponseStream`，可以边读边改
- 这类内容通常没必要走 `stream`，除非你明确想保留传输过程的流式性

常见误区：

- 请求的是 JSON，不代表会自动进入 `buffer`
- 是否缓冲只由 `responseMode` 决定

### 流式响应在不同模式下的表现

这里指文件下载、媒体资源、SSE、AI 输出流、其它 chunked/长文本流。

`buffer`：

- 代理会把上游响应完整读完
- 然后执行 `transformResponse`
- 适合“上游是流，但我只关心最终完整结果”的场景
- 对小体积且会结束的流是可行的
- 对大文件、超长流、不会结束的流不合适，会增加等待时间和内存占用

`stream`：

- 代理保持原始流式语义
- 最适合下载、媒体、实时流、逐条 SSE 处理
- 如果要改内容，需要在 `transformResponseStream` 中边读边改
- 这时拿到的是传输流，不能假设一个 chunk 就是一条完整业务消息

### 什么时候用 `buffer`

当你想拿到“完整响应结果”再处理时，用 `buffer`。

典型需求：

- 原始返回是 JSON，想根据 `code` 改返回结构
- 想给返回结果补字段
- 想统一包装接口格式
- 想先完整读出文本再替换内容
- 上游是 SSE 或其它流，但你想等它结束后再一次性返回给客户端

例如原始返回：

```json
{
  "code": 0,
  "data": {
    "name": "alice"
  }
}
```

你想改成：

```json
{
  "isSuccess": true,
  "data": {
    "name": "alice"
  }
}
```

这就应该用 `buffer + transformResponse`。

### 什么时候用 `stream`

当你想边读边转发，或者响应本身就是流时，用 `stream`。

典型需求：

- SSE 透传
- SSE 逐事件改写
- 普通文本流改写
- AI 输出流、下载流、长连接流处理

要注意一点：

- `stream` 模式拿到的是“传输流”
- 不是完整 body
- 也不能假设一个 chunk 就是一条完整业务消息

如果流有自己的协议边界，比如 SSE，最好先做协议级解析再改写。

## 5. 示例

### 示例 1：Buffer 模式下根据 `code` 改 JSON 返回

```ts
import { Buffer } from 'node:buffer';
import { createProxyServer } from './src/proxy/create-proxy-server.ts';

const server = createProxyServer({
  upstream: 'https://a.com',

  responseMode(context) {
    if (context.request.path.startsWith('/api')) {
      return 'buffer';
    }

    return 'stream';
  },

  hooks: {
    transformResponse(context) {
      const payload = context.response.json<{
        code: number;
        data?: unknown;
      }>();

      const nextPayload = {
        isSuccess: payload.code === 0,
        data: payload.data,
      };

      context.response.body = Buffer.from(JSON.stringify(nextPayload));
      context.response.headers['content-type'] = 'application/json; charset=utf-8';
    },
  },
});
```

这里之所以能这么写，是因为：

- 这次响应进入了 `buffer` 模式
- `transformResponse` 里拿到的是完整 `Buffer`
- `response.json()` 只是基于当前 `Buffer` 提供的读取辅助

即使上游响应头是 `application/json`，底层 `body` 仍然是 `Buffer`。  
代理保留的是原始字节，只是额外提供了更顺手的读取方法。

### 示例 2：Stream 模式下改普通文本流

```ts
import { Transform } from 'node:stream';
import { createProxyServer } from './src/proxy/create-proxy-server.ts';

const server = createProxyServer({
  upstream: 'http://localhost:4000',

  responseMode() {
    return 'stream';
  },

  hooks: {
    transformResponseStream(_context, stream) {
      return stream.pipe(
        new Transform({
          transform(chunk, _encoding, callback) {
            callback(null, chunk.toString('utf8').replaceAll('foo', 'bar'));
          },
        }),
      );
    },
  },
});
```

注意：

- 这里改的是传输中的 chunk
- 不是完整 body
- 如果协议不是纯文本，需要按协议边界处理，不能直接假设一个 chunk 就是一条完整消息

### 示例 3：SSE 逐事件改写

```ts
import { createProxyServer } from './src/proxy/create-proxy-server.ts';
import { createSseTransform } from './src/proxy/sse.ts';

const server = createProxyServer({
  upstream: 'http://localhost:4000',

  responseMode(context) {
    if (context.request.path.startsWith('/events')) {
      return 'stream';
    }

    return 'buffer';
  },

  hooks: {
    transformResponseStream(context, stream) {
      if (!context.response.isSse) {
        return stream;
      }

      return stream.pipe(
        createSseTransform({
          onEvent(event) {
            if (event.data === 'skip') {
              return null;
            }

            return {
              ...event,
              data: event.data ? `[proxy] ${event.data}` : event.data,
            };
          },
        }),
      );
    },
  },
});
```

要点：

- 只有当你明确选择 `stream` 时，SSE 才会按事件流返回给客户端
- 如果选择 `buffer`，SSE 会先被完整聚合，再进入 `transformResponse`
- 未配置 `responseMode` 时，SSE 默认也是 `stream`
- 在 `stream` 模式下 `context.response.body` 不可用
- 如果你要按“每一条事件”处理，应该用 `createSseTransform`

### 示例 4：Buffer 模式下聚合 SSE，最后再返回给客户端

```ts
import { Buffer } from 'node:buffer';
import { createProxyServer } from './src/proxy/create-proxy-server.ts';

const server = createProxyServer({
  upstream: 'http://localhost:4000',

  responseMode(context) {
    if (context.request.path.startsWith('/events')) {
      return 'buffer';
    }

    return 'stream';
  },

  hooks: {
    transformResponse(context) {
      if (!context.response.isSse) {
        return;
      }

      const result = {
        content: context.response.text(),
      };

      context.response.body = Buffer.from(JSON.stringify(result));
      context.response.headers['content-type'] = 'application/json; charset=utf-8';
    },
  },
});
```

要点：

- `buffer` 不关心上游是不是 SSE，只关心你是否要等待完整结束
- 如果上游是 SSE 且你没有手动改 `content-type`，框架会默认把 `text/event-stream` 降级为 `text/plain; charset=utf-8`
- 如果你在 `transformResponse` 里把结果重组为 JSON，以你自己设置的 `content-type` 为准


## 6. 可用命令

```bash
npm run dev
npm run build
npm run start
npm run typecheck
npm test
```

## 7. 技术选型

### 为什么选 Fastify

这个项目是一个 Node 代理服务，不是普通页面应用或纯路由服务。

在这个场景里，更看重的是：

- 和 Node 原生 HTTP 请求/响应足够贴近
- 能方便处理 header、body、stream
- 能在透明代理和局部接管响应之间切换
- 插件和生命周期足够清晰

Fastify 在这些点上比较合适。

它不是唯一能做这件事的框架，但在这个项目里比 Express 和 Hono 更顺手：

- 相比 Express，它更现代，结构更清晰，和插件式能力更一致
- 相比 Hono，在 Node 环境下做深度代理时，不需要额外绕一层更偏 Web 标准的抽象

所以这里选 Fastify，不是因为“它更流行”，而是因为它更适合作为代理服务宿主。

### 为什么选 `@fastify/reply-from`

这个项目的重点不是“快速配一个透明代理”，而是“把代理过程本身做成可编程处理管道”。

`@fastify/reply-from` 更适合作为这类能力的基础：

- 可以显式决定请求发到哪里
- 可以在转发前控制 method、headers、body
- 可以在拿到上游响应后决定直接透传还是接管处理
- 可以把这些能力再封装成自己的稳定 API
