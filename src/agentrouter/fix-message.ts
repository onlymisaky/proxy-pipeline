export function fixMessage(body: any) {
  if (
    body
    && body.messages
    && Array.isArray(body.messages)
  ) {
    // 将 "You are a helpful assistant." 替换为 "You are a helpful assistant"
    body.messages.forEach((message: any) => {
      if (Array.isArray(message.content)) {
        message.content.forEach((item: any) => {
          if (typeof item === 'string') {
            item = item.replace('You are a helpful assistant.', 'You are a helpful assistant .');
          } else if (typeof item.text === 'string') {
            item.text = item.text.replace('You are a helpful assistant.', 'You are a helpful assistant .');
          }
        })
      } else if (typeof message.content === 'string') {
        message.content = message.content.replace('You are a helpful assistant.', 'You are a helpful assistant .');
      }
    })
  }
}
