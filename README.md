# ACE Music Studio

A clean, dark local web studio for [ACE Music V1 Flash](https://github.com/ACE-Music/ACE-Music-V1-Flash),
the open music model that makes whole songs (vocals or instrumental, up to 10 minutes) on your own Mac.

- Describe the song, add lyrics, pick a length; 200 built-in example prompts
- Progress while it writes and renders, pause or stop
- Player with a waveform, MP3 / FLAC / WAV downloads
- History with search, likes, rename, reuse a prompt, retake from a moment

Everything runs on this computer at http://127.0.0.1:7870. Nothing is sent to the internet while you make songs.

## Install (Apple-chip Mac)

Needs [uv](https://docs.astral.sh/uv/) and about 12 GB of free disk.

```bash
git clone https://github.com/srabbee/ACE-Music.git ~/ACE-Music
~/ACE-Music/setup.sh
```

## Start and stop

```bash
~/ACE-Music/start.sh
```

```bash
~/ACE-Music/start.sh stop
```

How to use the page: [HOW-TO-USE.md](HOW-TO-USE.md).

## What is in this repository

| | |
| --- | --- |
| `studio/server.py` | a small local web server: serves the page and passes `/api` to the ACE Music service |
| `studio/web/` | the page (`index.html`, `style.css`, `app.js`) |
| `start.sh` | starts the page and the model service |
| `setup.sh` | downloads the ACE Music program (checksum checked), its source, a Python environment and the models |

The program, models, Python environment and your songs are downloaded or made on each computer and are not in git.

## Licences

This studio is built on ACE Music V1 Flash. Its code is under the Apache License 2.0; its model weights are under the
[ACE Music v1 Flash Community License Agreement](https://huggingface.co/ACE-Music/ACE-Music-V1-Flash/blob/main/LICENSE).
