# Final candidates: A3->E3 (and an octave-up check), 8-semitone sag on the second note, 4% vibrato,
# extra harmonics + a 2.5-3 kHz low-pass so tablet speakers (which roll off under ~300 Hz) still carry it.
import wave, numpy as np
from scipy.signal import butter, lfilter
fs = 48000
def tone(f0, dur, glide, vib, h):
    t = np.arange(int(fs*dur))/fs
    f = f0 * 2**((glide/1200)*(t/dur)) * (1 + vib*np.sin(2*np.pi*5.5*t))
    ph = 2*np.pi*np.cumsum(f)/fs
    x = sum(a*np.sin((i+1)*ph) for i, a in enumerate(h))
    return x * np.minimum(1, t/.02) * np.minimum(1, (dur-t)/.08)
def render(name, f1, f2, h, lp):
    out = np.zeros(int(fs*.8))
    a = tone(f1, .16, 0, .04, h); b = tone(f2, .38, -800, .04, h)
    out[:len(a)] += a; out[int(fs*.17):int(fs*.17)+len(b)] += .95*b
    bb, aa = butter(2, lp/(fs/2)); out = lfilter(bb, aa, out)
    bb, aa = butter(2, 90/(fs/2), 'high'); out = lfilter(bb, aa, out)
    out = out[:np.nonzero(np.abs(out) > 1e-4)[0][-1] + int(fs*.02)]; out *= 10**(-3/20)/np.abs(out).max()
    with wave.open(f'grid3/{name}.wav','wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(fs); w.writeframes((out*32767).astype('<i2').tobytes())
render('A3E3-h3', 220, 164.8, [1,.6,.45,.25], 2500)
render('A3E3-h5', 220, 164.8, [1,.7,.55,.4,.25,.15], 3000)
render('A4E4-h2', 440, 329.6, [1,.35], 1500)
render('C4G3-h4', 261.6, 196, [1,.6,.4,.25,.12], 2500)
