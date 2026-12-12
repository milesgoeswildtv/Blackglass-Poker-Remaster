"""Generate the original looping BLACK GLASS room tone and lounge beds."""
import math
from pathlib import Path
import subprocess
import tempfile
import wave
import numpy as np

rate = 32000
seconds = 20
size = rate * seconds
time = np.arange(size) / rate
random = np.random.default_rng(2071)
root = Path(__file__).resolve().parents[2] / 'public/cinematics/audio'
root.mkdir(parents=True, exist_ok=True)

def noise(low, high):
    frequency = np.fft.rfftfreq(size, 1 / rate)
    spectrum = np.fft.rfft(random.normal(size=size))
    envelope = (1 - np.exp(-(frequency / low) ** 2)) * np.exp(-(frequency / high) ** 2)
    signal = np.fft.irfft(spectrum * envelope, size)
    return signal / signal.std()

def room():
    return np.column_stack([
        .046 * noise(48, 580) + .009 * noise(310, 1590),
        .046 * noise(47, 572) + .009 * noise(310, 1590),
    ]) + (.015 * np.sin(2 * np.pi * 95 * time))[:, None]

def lounge():
    signal = np.zeros((size, 2))
    chords = [[43, 50, 53, 57, 62], [39, 46, 50, 55, 62], [41, 48, 52, 57, 64], [38, 45, 48, 53, 57]]
    note_time = np.arange(round(4.4 * rate)) / rate
    for bar, notes in enumerate(chords):
        for j, note in enumerate(notes):
            n = note_time
            frequency = 440 * 2 ** ((note - 69) / 12)
            envelope = (1 - np.exp(-n * 25)) * np.exp(-n * (1.05 + j * .19)) * (1 - n / n[-1])
            voice = np.sin(2 * np.pi * frequency * n + .16 * np.sin(2 * np.pi * 2 * frequency * n) * np.exp(-n * 2))
            voice += .17 * np.sin(2 * np.pi * frequency * 2.0 * n)
            pan = .34 + j * .066
            offset = round((bar * 5 + .13 + j * .102) * rate)
            signal[offset:offset + len(n)] += (voice * envelope * (.19 if j == 0 else .115))[:, None] * [math.sqrt(1 - pan), math.sqrt(pan)]
    return signal

def encode(name, buffer):
    with tempfile.TemporaryDirectory() as temporary:
        wav = Path(temporary) / (name + '.wav')
        with wave.open(str(wav), 'wb') as out:
            out.setparams((2, 2, rate, 0, 'NONE', ''))
            out.writeframes((np.clip(buffer, -1, 1) * 32766).astype('<i2').tobytes())
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(wav),
                        '-codec:a', 'libmp3lame', '-b:a', '48k', str(root / (name + '.mp3'))], check=True)

encode('room', room())
encode('late-lounge', lounge())
