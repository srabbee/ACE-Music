# ACE Music Studio

Makes whole songs (vocals or instrumental, up to 10 minutes) on this Mac with the
ACE Music V1 Flash model. Nothing is sent to the internet while you make songs.

## Start

```bash
~/ACE-Music/start.sh
```

This opens the studio at http://127.0.0.1:7870 and loads the models (the first start takes
a minute or two; the light at the top right turns green when they are ready).

Stop everything and free the memory:

```bash
~/ACE-Music/start.sh stop
```

## Make a song

1. **Describe the song**: style, instruments, mood, voice, tempo. Or press **✦ Inspire me** /
   **Examples** to start from one of the 200 built-in prompts.
2. **Lyrics**: write the words with section tags such as `[Verse]`, `[Chorus]`, `[Bridge]`.
   Empty lyrics (or the **Instrumental** switch) make an instrumental.
3. **Length**: drag the slider or pick a length; **Auto** lets the model choose from the lyrics.
4. **Generate song** (or ⌘ + Enter). The middle panel shows the progress: the model first writes the
   music, then renders the audio. On this M3 Pro a 30-second song took 35 seconds.
5. When it is finished: play it (Space bar or ▶), click the waveform to jump, download it as
   **MP3, FLAC or WAV**, like ♡ or rename ✎ it.

**Advanced settings**: a fixed seed (the same seed and prompt give the same song), up to 4 versions
at once, tempo, key, beats per bar, creativity, and "Write a score first" (on by default; it writes
the melody and chords first, which usually gives a better song; the score shows in the Score tab).

**History** (right): every song you made, with search and sorting. Click one to open it;
**Reuse this prompt** copies its settings back to Compose; **Retake from here** keeps the song up to
the point you are playing and writes the rest again; **Delete** removes it for good.

## Where things are

| | |
| --- | --- |
| `~/ACE-Music/songs` | your songs and their library |
| `~/ACE-Music/models` | the model files (about 10 GB) |
| `~/ACE-Music/studio` | this studio page (`server.py`, `web/`) |
| `~/ACE-Music/repo` | the ACE Music source code (version 0.1.1) |
| `~/ACE-Music/venv` | its Python environment |
| `~/ACE-Music/bin/acemusic` | the ACE Music command line (`acemusic --help`) |

The model weights are under the ACE Music v1 Flash Community License; the code is Apache 2.0.
