# River Poker · All-in

13 句牌桌语音，格式为 24 kHz、80 kbps 单声道 MP3。第二版只更换以下两句，保留原 ID。两句均从电影国语版剪辑分离人声，已去掉对手的台词并调整响度。「三千万本票」缩短了两段对白之间的停顿。

- `allShove` 对应[《赌侠Ⅱ之上海滩赌圣》片段](https://www.bilibili.com/video/BV18VBYBTEam/?t=106)中周星驰所饰角色的「梭哈！」。
- `bankDraft` 对应[《赌神》片段](https://www.bilibili.com/video/BV1BhxKeTEow/?t=106)中周润发所饰角色亮出本票的对白，原句说到「价值三千万美金」结束。

其余 11 句保持第一版录音，包括 5 句影视台词重配和 6 句原创喊话。使用本机 VoiceStudio Pro 的 Qwen3-TTS VoiceDesign 合成。

## 接入牌桌

`src/game/voice.ts` 直接引用本目录的 `manifest.json`。`src/ui/voice.ts` 从 `mp3/` 按 ID 加载语音。更新时保留现有路径和文件名，避免将同名文件另存到 `src/assets/voices/`，该路径下的同名资源会优先播放。客户端重新构建后即可包含新录音。

## 试听

压缩包内的 `preview.html` 可离线逐句试听，`preview.mp3` 可顺序连播。`wav/` 中是同名编辑版 WAV。每句时长、语言、组别、来源和响度见清单的 `clips`。
