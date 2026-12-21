"""music.py OUT.wav SECONDS: a soft 100 BPM bed (kick, offbeat hat, bass, pad) in A minor, one beat grid from frame 0."""
import math, random, struct, sys, wave
out, dur = sys.argv[1], float(sys.argv[2])
SR, BEAT = 44100, 0.6
random.seed(4)
chords = [(55.0, [220.0, 261.63, 329.63]), (43.65, [174.61, 220.0, 261.63]), (65.41, [261.63, 329.63, 392.0]), (49.0, [196.0, 246.94, 293.66])]
n = int(SR * dur)
frames = bytearray()
for i in range(n):
    t = i / SR
    tb = t % BEAT
    beat = int(t / BEAT)
    bass_f, pad = chords[(beat // 4) % 4]
    k = math.sin(2 * math.pi * (45 + 90 * math.exp(-tb * 28)) * tb) * math.exp(-tb * 10) * (0.55 if beat % 4 == 0 else 0.4)
    th = (t - BEAT / 2) % BEAT
    h = (random.random() * 2 - 1) * math.exp(-th * 55) * 0.05
    bass = math.sin(2 * math.pi * bass_f * t) * (1 - math.exp(-tb * 30)) * math.exp(-tb * 1.6) * 0.22
    swell = 0.5 + 0.5 * math.sin(2 * math.pi * t / (BEAT * 8))
    p = sum(math.sin(2 * math.pi * f * t + j) + 0.3 * math.sin(2 * math.pi * f * 2.003 * t) for j, f in enumerate(pad)) * 0.028 * (0.6 + 0.4 * swell)
    fade = min(1.0, t / 0.4, (dur - t) / 1.2)
    v = max(-1.0, min(1.0, (k + h + bass + p) * fade * 0.8))
    frames += struct.pack("<h", int(v * 32000))
w = wave.open(out, "wb"); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(bytes(frames)); w.close()
print("wrote", out)
