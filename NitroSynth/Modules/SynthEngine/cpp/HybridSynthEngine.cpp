#include "HybridSynthEngine.hpp"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <stdexcept>

namespace margelo::nitro::app::synthengine {

namespace {

constexpr double kTwoPi = 2.0 * M_PI;

inline double fastTanh(double x) {
  const double x2 = x * x;
  return x * (27.0 + x2) / (27.0 + 9.0 * x2);
}

inline double polyBlep(double t, double dt) {
  if (t < dt) {
    t /= dt;
    return t + t - t * t - 1.0;
  } else if (t > 1.0 - dt) {
    t = (t - 1.0) / dt;
    return t * t + t + t + 1.0;
  }
  return 0.0;
}

struct JunoVoice {
  double freq = 220.0;
  double phase = 0.0;
  double phaseSub = 0.0;
  // 4-pole IR3109-style resonant low-pass ladder filter state
  double s1 = 0.0, s2 = 0.0, s3 = 0.0, s4 = 0.0;
};

// Classic ADSR envelope matching Juno-60 ENV slider curves
inline double evalAdsr(double t, double gateSec, double attack, double decay, double sustain, double release) {
  const double a = std::clamp(attack, 0.002, 2.0);
  const double d = std::clamp(decay, 0.015, 2.5);
  const double s = std::clamp(sustain, 0.0, 1.0);
  const double r = std::clamp(release, 0.02, 3.0);

  if (t < gateSec) {
    if (t < a) {
      return t / a;
    }
    const double dt = t - a;
    return s + (1.0 - s) * std::exp(-dt / (d * 0.45));
  } else {
    double levelAtGate = s;
    if (gateSec < a) {
      levelAtGate = gateSec / a;
    } else {
      levelAtGate = s + (1.0 - s) * std::exp(-(gateSec - a) / (d * 0.45));
    }
    const double rt = t - gateSec;
    return levelAtGate * std::exp(-rt / (r * 0.42));
  }
}

SynthRenderStats renderJunoVoices(float* outL,
                                  float* outR,
                                  size_t maxFrames,
                                  double sr,
                                  const std::vector<double>& freqs,
                                  const JunoPatch& patch,
                                  double durationSec) {
  const auto t0 = std::chrono::steady_clock::now();

  const double dur = std::clamp(durationSec, 0.08, 4.0);
  const size_t desiredFrames = static_cast<size_t>(std::max(64.0, sr * dur));
  const size_t frames = std::min(maxFrames, desiredFrames);
  if (frames == 0 || freqs.empty() || outL == nullptr || outR == nullptr) {
    return SynthRenderStats(0, 0, 0, 0, 0, {});
  }

  std::vector<JunoVoice> voices;
  voices.reserve(freqs.size());
  for (size_t i = 0; i < freqs.size(); i++) {
    JunoVoice v;
    v.freq = std::clamp(freqs[i], 27.5, 4186.0);
    // Subtle analog voice phase offset + micro-detune per voice
    v.phase = static_cast<double>(i) * 0.17;
    v.phaseSub = static_cast<double>(i) * 0.31;
    voices.push_back(v);
  }

  const double voiceScale = 1.0 / std::sqrt(static_cast<double>(voices.size()));
  const double lfoRate = std::clamp(patch.lfoRate, 0.1, 14.0);
  const double lfoDepth = std::clamp(patch.lfoDepth, 0.0, 1.0);
  const double sawLvl = std::clamp(patch.sawLevel, 0.0, 1.0);
  const double pulseLvl = std::clamp(patch.pulseLevel, 0.0, 1.0);
  const double subLvl = std::clamp(patch.subLevel, 0.0, 1.0);
  const double basePwm = std::clamp(patch.pwm, 0.08, 0.92);
  const double hpfNorm = std::clamp(patch.hpf, 0.0, 1.0);
  const double vcfBase = std::clamp(patch.vcfFreq, 0.03, 0.98);
  const double vcfRes = std::clamp(patch.vcfRes, 0.0, 0.94);
  const double vcfEnv = std::clamp(patch.vcfEnv, 0.0, 1.0);
  const double driveGain = 1.0 + std::clamp(patch.drive, 0.0, 1.0) * 2.8;
  const int chorusMode = static_cast<int>(std::round(patch.chorusMode));

  // Gate duration leaves headroom for the release tail inside the buffer
  const double gateSec = std::max(0.06, dur - std::min(dur * 0.45, std::clamp(patch.release, 0.05, 1.4)));

  // 1-pole HPF state
  const double hpfHz = 24.0 + hpfNorm * hpfNorm * 680.0;
  const double hpfCoeff = std::exp(-kTwoPi * hpfHz / sr);
  double hpfPrevIn = 0.0;
  double hpfPrevOut = 0.0;

  // Authentic Juno-60 MN3009 dual Bucket-Brigade Delay Stereo Chorus
  const size_t bbdSize = static_cast<size_t>(sr * 0.025) + 8;
  std::vector<float> bbdRing(bbdSize, 0.0f);
  size_t bbdWrite = 0;

  double peakL = 0.0, peakR = 0.0, sumSq = 0.0;
  const size_t previewPoints = 64;
  std::vector<double> waveform(previewPoints, 0.0);
  const size_t previewWindow = std::min(frames, static_cast<size_t>(sr * 0.036));
  const size_t previewStart = std::min(frames > previewWindow ? frames - previewWindow : 0,
                                       static_cast<size_t>(sr * 0.035));

  for (size_t i = 0; i < frames; i++) {
    const double t = static_cast<double>(i) / sr;
    const double lfo = std::sin(kTwoPi * lfoRate * t);
    const double env = evalAdsr(t, gateSec, patch.attack, patch.decay, patch.sustain, patch.release);

    // Modulated PWM and VCF cutoff
    const double pw = std::clamp(basePwm + lfo * lfoDepth * 0.34, 0.06, 0.94);
    const double pitchMod = 1.0 + lfo * lfoDepth * 0.012;
    const double cutoffNorm = std::clamp(vcfBase + env * vcfEnv * 0.58 + lfo * lfoDepth * 0.08, 0.03, 0.97);
    const double cutoffHz = 95.0 * std::pow(135.0, cutoffNorm);
    const double g = std::min(0.82, 1.0 - std::exp(-kTwoPi * std::min(cutoffHz, sr * 0.42) / sr));
    const double feedback = vcfRes * 3.75;

    double monoMix = 0.0;
    for (size_t vi = 0; vi < voices.size(); vi++) {
      auto& v = voices[vi];
      const double microDetune = 1.0 + (static_cast<double>(vi) - 0.5 * static_cast<double>(voices.size() - 1)) * 0.0018;
      const double dt = (v.freq * pitchMod * microDetune) / sr;
      const double dtSub = dt * 0.5;

      v.phase += dt;
      if (v.phase >= 1.0) v.phase -= 1.0;
      v.phaseSub += dtSub;
      if (v.phaseSub >= 1.0) v.phaseSub -= 1.0;

      // Juno-60 DCO: Sawtooth + PWM Pulse + -1oct Square Sub
      const double saw = (2.0 * v.phase - 1.0) - polyBlep(v.phase, dt);
      const double pulse = (v.phase < pw ? 1.0 : -1.0) + polyBlep(v.phase, dt) -
                           polyBlep(std::fmod(v.phase + (1.0 - pw), 1.0), dt);
      const double sub = v.phaseSub < 0.5 ? 1.0 : -1.0;

      const double osc = (saw * sawLvl * 0.55 + pulse * pulseLvl * 0.52 + sub * subLvl * 0.45);

      // 4-pole IR3109 resonant low-pass ladder filter
      const double x = fastTanh(osc - feedback * v.s4);
      v.s1 += g * (x - v.s1);
      v.s2 += g * (v.s1 - v.s2);
      v.s3 += g * (v.s2 - v.s3);
      v.s4 += g * (v.s3 - v.s4);
      monoMix += v.s4;
    }

    monoMix *= voiceScale * env;

    // HPF stage
    double hpfOut = monoMix;
    if (hpfNorm > 0.01) {
      hpfOut = hpfCoeff * (hpfPrevOut + monoMix - hpfPrevIn);
      hpfPrevIn = monoMix;
      hpfPrevOut = hpfOut;
    }

    const double dry = fastTanh(hpfOut * driveGain) * 0.78;
    bbdRing[bbdWrite] = static_cast<float>(dry);

    double left = dry;
    double right = dry;

    if (chorusMode > 0) {
      // Chorus I = lush slow 0.51 Hz triangle-like BBD sweep; Chorus II = wider faster 0.86 Hz sweep
      const double rate = chorusMode == 1 ? 0.51 : 0.86;
      const double depthMs = chorusMode == 1 ? 2.4 : 3.9;
      const double centerMs = chorusMode == 1 ? 4.6 : 5.8;
      const double lfoC = std::sin(kTwoPi * rate * t);
      const double delayL = (centerMs + depthMs * lfoC) * 0.001 * sr;
      const double delayR = (centerMs - depthMs * lfoC) * 0.001 * sr;

      auto readBbd = [&](double dSamples) -> double {
        const double clamped = std::clamp(dSamples, 1.0, static_cast<double>(bbdSize - 3));
        const size_t i0 = static_cast<size_t>(clamped);
        const double frac = clamped - static_cast<double>(i0);
        const size_t idx0 = (bbdWrite + bbdSize - i0) % bbdSize;
        const size_t idx1 = (bbdWrite + bbdSize - (i0 + 1)) % bbdSize;
        return static_cast<double>(bbdRing[idx0]) * (1.0 - frac) + static_cast<double>(bbdRing[idx1]) * frac;
      };

      const double wetL = readBbd(delayL);
      const double wetR = readBbd(delayR);
      const double wetMix = chorusMode == 1 ? 0.46 : 0.62;
      left = dry * (1.0 - wetMix * 0.32) + wetL * wetMix;
      right = dry * (1.0 - wetMix * 0.32) + wetR * wetMix;
    }

    bbdWrite = (bbdWrite + 1) % bbdSize;

    // Gentle fade-out at the very end to avoid buffer-tail clicks
    const size_t fadeLen = std::min<size_t>(frames / 10, 256);
    const double tailFade = (frames - i) < fadeLen ? static_cast<double>(frames - i) / static_cast<double>(fadeLen) : 1.0;

    const float sL = static_cast<float>(std::clamp(left * tailFade, -0.98, 0.98));
    const float sR = static_cast<float>(std::clamp(right * tailFade, -0.98, 0.98));
    outL[i] = sL;
    outR[i] = sR;

    peakL = std::max(peakL, static_cast<double>(std::fabs(sL)));
    peakR = std::max(peakR, static_cast<double>(std::fabs(sR)));
    sumSq += 0.5 * (static_cast<double>(sL) * sL + static_cast<double>(sR) * sR);
  }

  for (size_t p = 0; p < previewPoints; p++) {
    const size_t idx = std::min(frames - 1, previewStart + (p * std::max<size_t>(1, previewWindow)) / previewPoints);
    waveform[p] = static_cast<double>(outL[idx]);
  }

  const auto t1 = std::chrono::steady_clock::now();
  const double renderUs = std::chrono::duration<double, std::micro>(t1 - t0).count();
  const double rms = std::sqrt(sumSq / static_cast<double>(frames));
  return SynthRenderStats(static_cast<double>(frames), peakL, peakR, rms, renderUs, std::move(waveform));
}

} // namespace

HybridSynthEngine::HybridSynthEngine(double sampleRate) : HybridObject(), _sampleRate(sampleRate) {
  if (!(sampleRate >= 8000.0 && sampleRate <= 192000.0)) {
    throw std::invalid_argument("SynthEngine: sampleRate must be between 8000 and 192000 Hz.");
  }
}

std::vector<std::string> HybridSynthEngine::getPresetNames() {
  return {"11 Neon Brass", "22 Sunset Pad", "34 Midnight Bass", "46 Synthwave Arp", "58 Velvet Strings"};
}

double HybridSynthEngine::getSampleRate() {
  return _sampleRate;
}

SynthRenderStats HybridSynthEngine::renderVoiceInto(const ArrayBuffer& leftChannel,
                                                    const ArrayBuffer& rightChannel,
                                                    double frequencyHz,
                                                    const JunoPatch& patch,
                                                    double durationSec) {
  return renderChordInto(leftChannel, rightChannel, {frequencyHz}, patch, durationSec);
}

SynthRenderStats HybridSynthEngine::renderChordInto(const ArrayBuffer& leftChannel,
                                                    const ArrayBuffer& rightChannel,
                                                    const std::vector<double>& frequencies,
                                                    const JunoPatch& patch,
                                                    double durationSec) {
  float* outL = reinterpret_cast<float*>(leftChannel.data());
  float* outR = reinterpret_cast<float*>(rightChannel.data());
  const size_t maxFrames = std::min(leftChannel.size(), rightChannel.size()) / sizeof(float);
  return renderJunoVoices(outL, outR, maxFrames, _sampleRate, frequencies, patch, durationSec);
}

Promise<ArrayBuffer> HybridSynthEngine::renderChordAsync(const std::vector<double>& frequencies,
                                                         const JunoPatch& patch,
                                                         double durationSec) {
  const double sr = _sampleRate;
  return Promise<ArrayBuffer>::async([sr, frequencies, patch, durationSec]() {
    const size_t frames = static_cast<size_t>(std::max(64.0, sr * std::clamp(durationSec, 0.08, 4.0)));
    std::vector<float> left(frames);
    std::vector<float> right(frames);
    renderJunoVoices(left.data(), right.data(), frames, sr, frequencies, patch, durationSec);
    ArrayBuffer interleaved = ArrayBuffer::allocate(frames * 2 * sizeof(float));
    float* out = reinterpret_cast<float*>(interleaved.data());
    for (size_t i = 0; i < frames; i++) {
      out[i * 2] = left[i];
      out[i * 2 + 1] = right[i];
    }
    return interleaved;
  });
}

std::vector<double> HybridSynthEngine::sampleOscilloscope(double timeSec,
                                                          double frequencyHz,
                                                          const JunoPatch& patch,
                                                          double points) {
  const size_t n = static_cast<size_t>(std::clamp(points, 16.0, 256.0));
  std::vector<double> out(n);
  const double f = std::clamp(frequencyHz, 55.0, 1760.0);
  const double harm = 0.20 + std::clamp(patch.vcfFreq, 0.0, 1.0) * 0.80;
  const double resRipple = std::clamp(patch.vcfRes, 0.0, 0.94) * 0.45;
  const double gain = 1.0 + std::clamp(patch.drive, 0.0, 1.0) * 2.0;
  const double chorusWobble = patch.chorusMode > 0 ? 0.14 * std::sin(timeSec * (patch.chorusMode == 1 ? 3.2 : 5.4)) : 0.0;

  for (size_t i = 0; i < n; i++) {
    const double u = static_cast<double>(i) / static_cast<double>(n - 1);
    const double ph = (u * 2.75 + timeSec * (f / 140.0) + chorusWobble) * kTwoPi;
    const double saw = patch.sawLevel * (0.58 * std::sin(ph) + 0.28 * harm * std::sin(2.0 * ph) + 0.14 * harm * std::sin(3.0 * ph));
    const double pulse = patch.pulseLevel * 0.50 * fastTanh(2.4 * std::sin(ph + patch.pwm * 1.4));
    const double sub = patch.subLevel * 0.42 * std::sin(ph * 0.5);
    const double ring = resRipple * std::sin(ph * (3.0 + patch.vcfFreq * 5.0));
    const double window = 0.22 + 0.78 * std::sin(u * M_PI);
    out[i] = fastTanh((saw + pulse + sub + ring) * gain) * window;
  }
  return out;
}

} // namespace margelo::nitro::app::synthengine
