"use strict";

/**
 * GLACIER SOLENOID
 * Five-Level 2D HTML5 Canvas Strategy & Physics Puzzle Game
 *
 * Classes:
 *  1. AudioManager
 *  2. ParticleSystem
 *  3. CollisionManager
 *  4. MagneticEnergyManager
 *  5. Player
 *  6. MagneticBlock
 *  7. PinLock
 *  8. Bridge
 *  9. Solenoid
 * 10. SnowCornice
 * 11. FallingIce
 * 12. LevelManager
 * 13. HUDManager
 * 14. Game
 */

const CANVAS_W = 1280;
const CANVAS_H = 720;

const GAME_STATES = Object.freeze({
  MAIN_MENU: "MAIN_MENU",
  HOW_TO_PLAY: "HOW_TO_PLAY",
  LEVEL_SELECT: "LEVEL_SELECT",
  SOUND_SETTINGS: "SOUND_SETTINGS",
  LEVEL_1: "LEVEL_1",
  LEVEL_2: "LEVEL_2",
  LEVEL_3: "LEVEL_3",
  LEVEL_4: "LEVEL_4",
  LEVEL_5: "LEVEL_5",
  PAUSED: "PAUSED",
  LEVEL_COMPLETE: "LEVEL_COMPLETE",
  GAME_OVER: "GAME_OVER",
  FINAL_VICTORY: "FINAL_VICTORY",
});

const STORAGE_KEY = "glacier_solenoid_save_v2";

/* ============================================================================
 * 1. AUDIO MANAGER (Web Audio API)
 * ============================================================================ */
class AudioManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.ambientGain = null;
    this.ambientStarted = false;
    this.enabled = true;
    this.ambientEnabled = true;
    this.volume = 0.65;
    this.lastSlideTime = 0;
    this.lastCorniceTime = 0;
    this.lastCrackTime = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.enabled ? this.volume : 0;
    this.masterGain.connect(this.ctx.destination);

    this.startAmbient();
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime, 0.05);
    }
  }

  setAmbientEnabled(enabled) {
    this.ambientEnabled = Boolean(enabled);
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(this.ambientEnabled ? 0.14 : 0, this.ctx.currentTime, 0.08);
    }
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, val));
    if (this.masterGain && this.ctx && this.enabled) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  startAmbient() {
    if (!this.ctx || this.ambientStarted) return;
    this.ambientStarted = true;

    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = this.ambientEnabled ? 0.14 : 0;
    this.ambientGain.connect(this.masterGain);

    // Filtered noise for cold alpine wind
    const bufferSize = this.ctx.sampleRate * 3;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = data[i];
      data[i] *= 2.4;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 340;
    filter.Q.value = 1.4;

    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.12;
    lfoGain.gain.value = 160;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    noise.connect(filter);
    filter.connect(this.ambientGain);
    noise.start();

    // Subtle crystalline pad drone
    const freqs = [110, 164.81, 220];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx === 1 ? "triangle" : "sine";
      osc.frequency.value = f;
      g.gain.value = idx === 0 ? 0.09 : 0.035;
      osc.connect(g);
      g.connect(this.ambientGain);
      osc.start();
    });
  }

  playTone({ freq = 440, endFreq = null, type = "sine", duration = 0.14, gain = 0.25, delay = 0 }) {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playClick() {
    this.playTone({ freq: 680, endFreq: 940, type: "triangle", duration: 0.07, gain: 0.2 });
  }

  playSelect() {
    this.playTone({ freq: 520, endFreq: 780, type: "sine", duration: 0.09, gain: 0.18 });
  }

  playJump() {
    this.playTone({ freq: 210, endFreq: 490, type: "sine", duration: 0.16, gain: 0.22 });
  }

  playBlockSlide() {
    const now = performance.now();
    if (now - this.lastSlideTime < 160) return;
    this.lastSlideTime = now;
    this.playTone({ freq: 135, endFreq: 98, type: "triangle", duration: 0.09, gain: 0.12 });
  }

  playPolaritySwitch(polarity) {
    if (polarity === "+") {
      this.playTone({ freq: 390, endFreq: 660, type: "sawtooth", duration: 0.14, gain: 0.15 });
    } else {
      this.playTone({ freq: 620, endFreq: 330, type: "triangle", duration: 0.14, gain: 0.18 });
    }
  }

  playSolenoidCharge() {
    this.playTone({ freq: 220, endFreq: 554, type: "sawtooth", duration: 0.28, gain: 0.16 });
    this.playTone({ freq: 330, endFreq: 660, type: "sine", duration: 0.28, gain: 0.15, delay: 0.05 });
  }

  playPulse(rating) {
    if (rating === "PERFECT") {
      this.playTone({ freq: 587.33, endFreq: 880, type: "sine", duration: 0.18, gain: 0.28 });
      this.playTone({ freq: 1174.66, type: "triangle", duration: 0.22, gain: 0.18, delay: 0.05 });
    } else if (rating === "GOOD") {
      this.playTone({ freq: 440, endFreq: 587.33, type: "triangle", duration: 0.16, gain: 0.24 });
    } else {
      this.playError();
    }
  }

  playPinLock() {
    this.playTone({ freq: 180, endFreq: 90, type: "square", duration: 0.12, gain: 0.2 });
    this.playTone({ freq: 523.25, endFreq: 783.99, type: "triangle", duration: 0.22, gain: 0.25, delay: 0.08 });
  }

  playBridgeActivate() {
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((n, idx) => {
      this.playTone({ freq: n, type: "sine", duration: 0.25, gain: 0.2, delay: idx * 0.08 });
    });
  }

  playCrystalCollect() {
    this.playTone({ freq: 659.25, endFreq: 987.77, type: "sine", duration: 0.14, gain: 0.22 });
    this.playTone({ freq: 1318.5, type: "triangle", duration: 0.18, gain: 0.16, delay: 0.06 });
  }

  playIceCrack() {
    const now = performance.now();
    if (now - this.lastCrackTime < 220) return;
    this.lastCrackTime = now;
    this.playTone({ freq: 310, endFreq: 110, type: "square", duration: 0.09, gain: 0.1 });
  }

  playError() {
    this.playTone({ freq: 190, endFreq: 115, type: "sawtooth", duration: 0.22, gain: 0.22 });
    this.playTone({ freq: 155, endFreq: 95, type: "square", duration: 0.22, gain: 0.14, delay: 0.04 });
  }

  playCorniceMove() {
    const now = performance.now();
    if (now - this.lastCorniceTime < 550) return;
    this.lastCorniceTime = now;
    this.playTone({ freq: 145, endFreq: 85, type: "triangle", duration: 0.24, gain: 0.09 });
  }

  playHurt() {
    this.playTone({ freq: 240, endFreq: 75, type: "sawtooth", duration: 0.28, gain: 0.28 });
  }

  playVictory() {
    const fanfare = [523.25, 659.25, 783.99, 1046.5];
    fanfare.forEach((n, i) => {
      this.playTone({ freq: n, type: "triangle", duration: 0.32, gain: 0.24, delay: i * 0.11 });
    });
  }

  playGameOver() {
    const notes = [329.63, 293.66, 246.94, 174.61];
    notes.forEach((n, i) => {
      this.playTone({ freq: n, type: "sawtooth", duration: 0.3, gain: 0.18, delay: i * 0.14 });
    });
  }
}

/* ============================================================================
 * 2. PARTICLE SYSTEM
 * ============================================================================ */
class ParticleSystem {
  constructor() {
    this.particles = [];
    this.waves = [];
    this.snowflakes = [];
    this.initSnow(95);
  }

  initSnow(count) {
    this.snowflakes = [];
    for (let i = 0; i < count; i++) {
      this.snowflakes.push({
        x: Math.random() * CANVAS_W,
        y: Math.random() * CANVAS_H,
        r: 1 + Math.random() * 2.4,
        vy: 18 + Math.random() * 38,
        vx: -10 + Math.random() * 20,
        alpha: 0.25 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  clearDynamic() {
    this.particles = [];
    this.waves = [];
  }

  emitBurst(x, y, {
    count = 14,
    color = "#67e8f9",
    speedMin = 40,
    speedMax = 180,
    sizeMin = 2,
    sizeMax = 5,
    lifeMin = 0.35,
    lifeMax = 0.85,
    gravity = 220,
    angleMin = 0,
    angleMax = Math.PI * 2,
  } = {}) {
    for (let i = 0; i < count; i++) {
      const ang = angleMin + Math.random() * (angleMax - angleMin);
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      const life = lifeMin + Math.random() * (lifeMax - lifeMin);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: sizeMin + Math.random() * (sizeMax - sizeMin),
        color,
        life,
        maxLife: life,
        gravity,
      });
    }
  }

  emitWave(x, y, color = "#a855f7", maxRadius = 110, duration = 0.55) {
    this.waves.push({
      x,
      y,
      color,
      radius: 10,
      maxRadius,
      life: duration,
      maxLife: duration,
    });
  }

  update(dt, windX = 0, stormMode = false) {
    const targetCount = stormMode ? 155 : 90;
    while (this.snowflakes.length < targetCount) {
      this.snowflakes.push({
        x: Math.random() * CANVAS_W,
        y: -5,
        r: 1 + Math.random() * 2.5,
        vy: 25 + Math.random() * 48,
        vx: -15 + Math.random() * 30,
        alpha: 0.3 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
      });
    }
    if (this.snowflakes.length > targetCount) {
      this.snowflakes.length = targetCount;
    }

    for (const s of this.snowflakes) {
      s.phase += dt * 1.8;
      const sway = Math.sin(s.phase) * 18;
      s.x += (s.vx + windX + sway) * dt;
      s.y += s.vy * (stormMode ? 1.45 : 1) * dt;
      if (s.y > CANVAS_H + 6) {
        s.y = -6;
        s.x = Math.random() * CANVAS_W;
      }
      if (s.x < -10) s.x = CANVAS_W + 8;
      if (s.x > CANVAS_W + 10) s.x = -8;
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.life -= dt;
      if (w.life <= 0) {
        this.waves.splice(i, 1);
        continue;
      }
      const t = 1 - w.life / w.maxLife;
      w.radius = 12 + (w.maxRadius - 12) * (1 - Math.pow(1 - t, 2));
    }
  }

  renderSnow(ctx) {
    ctx.save();
    for (const s of this.snowflakes) {
      ctx.fillStyle = `rgba(226, 244, 255, ${s.alpha})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  renderDynamic(ctx) {
    ctx.save();
    for (const w of this.waves) {
      const alpha = Math.max(0, w.life / w.maxLife);
      ctx.strokeStyle = w.color;
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = 3.5 * alpha + 1;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/* ============================================================================
 * 3. COLLISION MANAGER
 * ============================================================================ */
class CollisionManager {
  static aabb(a, b) {
    return (
      a.x < b.x + b.w &&
      a.x + a.w > b.x &&
      a.y < b.y + b.h &&
      a.y + a.h > b.y
    );
  }

  static pointInRect(px, py, rect, pad = 0) {
    return (
      px >= rect.x - pad &&
      px <= rect.x + rect.w + pad &&
      py >= rect.y - pad &&
      py <= rect.y + rect.h + pad
    );
  }
}

/* ============================================================================
 * 4. MAGNETIC ENERGY MANAGER & CRYSTALS
 * ============================================================================ */
class MagneticEnergyManager {
  constructor({ initialEnergy = 100, pulseCost = 0, missCost = 10, limited = false, crystals = [] } = {}) {
    this.maxEnergy = 100;
    this.energy = initialEnergy;
    this.pulseCost = pulseCost;
    this.missCost = missCost;
    this.limited = limited;
    this.crystals = crystals.map((c, idx) => ({
      id: idx + 1,
      x: c.x,
      y: c.y,
      w: 22,
      h: 28,
      value: c.value || 25,
      collected: false,
      bobPhase: idx * 1.4,
    }));
  }

  consumePulse(rating) {
    if (rating === "PERFECT") {
      // Perfect pulses are super-efficient (slight refund on generous levels, small cost on tight ones)
      const delta = this.limited ? -Math.max(2, Math.floor(this.pulseCost * 0.5)) : 5;
      this.modify(delta);
    } else if (rating === "GOOD") {
      this.modify(-this.pulseCost);
    } else {
      this.modify(-this.missCost);
    }
  }

  modify(delta) {
    this.energy = Math.max(0, Math.min(this.maxEnergy, this.energy + delta));
  }

  isDepleted() {
    return this.energy <= 0;
  }

  update(dt, player, audio, particles, game) {
    for (const c of this.crystals) {
      if (c.collected) continue;
      c.bobPhase += dt * 3.2;
      if (CollisionManager.aabb(player, c)) {
        c.collected = true;
        this.modify(c.value);
        game.addScore(50);
        audio.playCrystalCollect();
        particles.emitBurst(c.x + c.w / 2, c.y + c.h / 2, {
          count: 18,
          color: "#67e8f9",
          speedMin: 50,
          speedMax: 180,
        });
        particles.emitWave(c.x + c.w / 2, c.y + c.h / 2, "#38bdf8", 65, 0.4);
        game.showTransient(`Magnetic Crystal! +${c.value}% Energy & +50 pts`, 1.8);
      }
    }
  }

  render(ctx, time) {
    for (const c of this.crystals) {
      if (c.collected) continue;
      const cx = c.x + c.w / 2;
      const cy = c.y + c.h / 2 + Math.sin(c.bobPhase) * 4;

      ctx.save();
      ctx.shadowColor = "#67e8f9";
      ctx.shadowBlur = 14 + Math.sin(time * 5 + c.id) * 4;

      const grad = ctx.createLinearGradient(cx, cy - 14, cx, cy + 14);
      grad.addColorStop(0, "#ecfeff");
      grad.addColorStop(0.5, "#38bdf8");
      grad.addColorStop(1, "#a855f7");

      ctx.fillStyle = grad;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 14);
      ctx.lineTo(cx + 10, cy - 2);
      ctx.lineTo(cx + 6, cy + 13);
      ctx.lineTo(cx - 6, cy + 13);
      ctx.lineTo(cx - 10, cy - 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner crystal facet
      ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 14);
      ctx.lineTo(cx, cy + 13);
      ctx.stroke();

      ctx.restore();
    }
  }
}

/* ============================================================================
 * 5. PLAYER CHARACTER
 * ============================================================================ */
class Player {
  constructor(x, y) {
    this.spawnX = x;
    this.spawnY = y;
    this.x = x;
    this.y = y;
    this.w = 30;
    this.h = 48;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    this.onGround = false;
    this.coyoteTimer = 0;
    this.walkCycle = 0;
    this.pushing = false;
    this.health = 100;
    this.maxHealth = 100;
    this.invulnTimer = 0;
  }

  update(dt, input, solids, blocks, audio, particles) {
    const moveSpeed = 242;
    const gravity = 1220;
    const jumpSpeed = -508;

    let moveDir = 0;
    if (input.left) moveDir -= 1;
    if (input.right) moveDir += 1;

    if (moveDir !== 0) {
      this.facing = moveDir;
      this.vx = moveDir * moveSpeed;
    } else {
      this.vx *= Math.pow(0.001, dt);
      if (Math.abs(this.vx) < 8) this.vx = 0;
    }

    if (this.onGround) {
      this.coyoteTimer = 0.09;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (input.jumpPressed && this.coyoteTimer > 0) {
      this.vy = jumpSpeed;
      this.onGround = false;
      this.coyoteTimer = 0;
      audio.playJump();
      particles.emitBurst(this.x + this.w / 2, this.y + this.h, {
        count: 8,
        color: "#bae6fd",
        speedMin: 25,
        speedMax: 90,
        lifeMin: 0.2,
        lifeMax: 0.45,
        angleMin: Math.PI * 1.1,
        angleMax: Math.PI * 1.9,
      });
    }

    this.vy = Math.min(820, this.vy + gravity * dt);

    // Move horizontally & push magnetic blocks
    this.pushing = false;
    const prevX = this.x;
    this.x += this.vx * dt;

    if (this.x < 0) {
      this.x = 0;
      this.vx = 0;
    }
    if (this.x + this.w > CANVAS_W) {
      this.x = CANVAS_W - this.w;
      this.vx = 0;
    }

    for (const s of solids) {
      if (CollisionManager.aabb(this, s)) {
        if (this.vx > 0) this.x = s.x - this.w;
        else if (this.vx < 0) this.x = s.x + s.w;
        this.vx = 0;
      }
    }

    for (const b of blocks) {
      if (b.lockedInSolenoid) continue;
      if (CollisionManager.aabb(this, b)) {
        const verticalOverlap = Math.min(this.y + this.h, b.y + b.h) - Math.max(this.y, b.y);
        if (verticalOverlap > 10) {
          const pushDir = this.x + this.w / 2 < b.x + b.w / 2 ? 1 : -1;
          if ((pushDir > 0 && this.x > prevX) || (pushDir < 0 && this.x < prevX)) {
            const pushAmount = pushDir * 165 * dt;
            b.beingPushed = true;
            const pushed = b.tryPush(pushAmount, solids, blocks);
            this.pushing = true;
            if (pushed) {
              audio.playBlockSlide();
              if (Math.random() < 0.35) {
                particles.emitBurst(
                  pushDir > 0 ? b.x + b.w : b.x,
                  b.y + b.h - 2,
                  {
                    count: 2,
                    color: "#e0f2fe",
                    speedMin: 20,
                    speedMax: 60,
                    sizeMin: 1.5,
                    sizeMax: 3,
                    lifeMin: 0.15,
                    lifeMax: 0.3,
                  }
                );
              }
            }
          }
          if (this.x + this.w / 2 < b.x + b.w / 2) {
            this.x = b.x - this.w;
          } else {
            this.x = b.x + b.w;
          }
        }
      }
    }

    // Move vertically
    this.y += this.vy * dt;
    this.onGround = false;

    for (const s of solids) {
      if (CollisionManager.aabb(this, s)) {
        if (this.vy > 0) {
          this.y = s.y - this.h;
          this.vy = 0;
          this.onGround = true;
          if (s.unstable && s.state === "intact") {
            s.state = "cracking";
            audio.playIceCrack();
          }
        } else if (this.vy < 0) {
          this.y = s.y + s.h;
          this.vy = 0;
        }
      }
    }

    for (const b of blocks) {
      if (CollisionManager.aabb(this, b)) {
        if (this.vy > 0 && this.y + this.h - this.vy * dt <= b.y + 10) {
          this.y = b.y - this.h;
          this.vy = 0;
          this.onGround = true;
        } else if (this.vy < 0) {
          this.y = b.y + b.h;
          this.vy = 0;
        }
      }
    }

    if (this.onGround && Math.abs(this.vx) > 20) {
      this.walkCycle += dt * 11;
    } else if (!this.onGround) {
      this.walkCycle = 0.7;
    } else {
      this.walkCycle = 0;
    }

    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    }
  }

  takeDamage(amount, knockDir, audio, particles) {
    if (this.invulnTimer > 0) return false;
    this.health = Math.max(0, this.health - amount);
    this.invulnTimer = 1.1;
    this.vy = -255;
    this.vx = knockDir * 210;
    audio.playHurt();
    particles.emitBurst(this.x + this.w / 2, this.y + this.h / 2, {
      count: 18,
      color: "#fb7185",
      speedMin: 60,
      speedMax: 210,
    });
    return true;
  }

  render(ctx, time) {
    ctx.save();

    if (this.invulnTimer > 0 && Math.floor(this.invulnTimer * 16) % 2 === 0) {
      ctx.globalAlpha = 0.42;
    }

    const cx = this.x + this.w / 2;
    const headX = cx + this.facing * 9;
    const headY = this.y + 10;
    const beamLen = 140;
    const grad = ctx.createRadialGradient(headX, headY, 2, headX + this.facing * beamLen * 0.65, headY + 8, beamLen);
    grad.addColorStop(0, "rgba(186, 230, 253, 0.34)");
    grad.addColorStop(0.5, "rgba(103, 232, 249, 0.11)");
    grad.addColorStop(1, "rgba(103, 232, 249, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(headX, headY);
    ctx.lineTo(headX + this.facing * beamLen, headY - 34);
    ctx.lineTo(headX + this.facing * beamLen, headY + 52);
    ctx.closePath();
    ctx.fill();

    if (this.onGround) {
      ctx.fillStyle = "rgba(2, 8, 22, 0.45)";
      ctx.beginPath();
      ctx.ellipse(cx, this.y + this.h + 1, 14, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.translate(cx, this.y + this.h);
    ctx.scale(this.facing, 1);

    const legSwing = Math.sin(this.walkCycle) * 6;
    const bob = this.onGround ? Math.abs(Math.cos(this.walkCycle)) * -1.8 : -2;

    // Backpack
    ctx.fillStyle = "#1e3a5f";
    ctx.strokeStyle = "#67e8f9";
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, -15, -34 + bob, 9, 20, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(-13, -29 + bob, 4, 9);

    // Snow boots
    ctx.fillStyle = "#0f172a";
    roundRectPath(ctx, -8 + legSwing * 0.5, -13, 7, 13, 2);
    ctx.fill();
    roundRectPath(ctx, 1 - legSwing * 0.5, -13, 7, 13, 2);
    ctx.fill();
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(-8 + legSwing * 0.5, -4, 7, 3);
    ctx.fillRect(1 - legSwing * 0.5, -4, 7, 3);

    // Winter jacket
    const jacketGrad = ctx.createLinearGradient(0, -35 + bob, 0, -11 + bob);
    jacketGrad.addColorStop(0, "#2563eb");
    jacketGrad.addColorStop(1, "#1d4ed8");
    ctx.fillStyle = jacketGrad;
    ctx.strokeStyle = "#93c5fd";
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, -9, -35 + bob, 18, 23, 5);
    ctx.fill();
    ctx.stroke();

    // Fur collar
    ctx.fillStyle = "#e0f2fe";
    roundRectPath(ctx, -8, -36 + bob, 16, 5, 2.5);
    ctx.fill();

    // Arm
    ctx.strokeStyle = "#3b82f6";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(2, -29 + bob);
    if (this.pushing) {
      ctx.lineTo(15, -24 + bob);
    } else {
      ctx.lineTo(7 - legSwing * 0.4, -19 + bob);
    }
    ctx.stroke();

    // Protective helmet & visor
    ctx.fillStyle = "#f1f5f9";
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, -41 + bob, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#082f49";
    roundRectPath(ctx, 1, -45 + bob, 8, 7, 3);
    ctx.fill();
    ctx.fillStyle = "rgba(103, 232, 249, 0.85)";
    ctx.fillRect(3, -43.5 + bob, 5, 2.5);

    // Headlamp
    ctx.fillStyle = "#facc15";
    ctx.shadowColor = "#67e8f9";
    ctx.shadowBlur = 8 + Math.sin(time * 4) * 2;
    ctx.beginPath();
    ctx.arc(8, -45.5 + bob, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.restore();
  }
}

/* ============================================================================
 * 6. MAGNETIC BLOCK
 * ============================================================================ */
class MagneticBlock {
  constructor({ id, x, y, polarity = "+", homeX = x, homeY = y, polarityLocked = false }) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.homeX = homeX;
    this.homeY = homeY;
    this.w = 42;
    this.h = 42;
    this.vx = 0;
    this.vy = 0;
    this.polarity = polarity; // "+" or "-"
    this.polarityLocked = polarityLocked;
    this.onGround = false;
    this.selected = false;
    this.lockedInSolenoid = false;
    this.beingPushed = false;
    this.flipAnim = 0;
    this.repelFlash = 0;
  }

  flipPolarity(audio, particles, game) {
    if (this.lockedInSolenoid) return false;
    if (this.polarityLocked) {
      audio.playError();
      this.repelFlash = 0.6;
      if (game) game.showTransient(`Block ${this.id} has a LOCKED polarity core — reposition it instead!`, 2.2);
      return false;
    }
    this.polarity = this.polarity === "+" ? "-" : "+";
    this.flipAnim = 1;
    audio.playPolaritySwitch(this.polarity);
    particles.emitBurst(this.x + this.w / 2, this.y + this.h / 2, {
      count: 14,
      color: this.polarity === "+" ? "#ff4d6d" : "#38bdf8",
      speedMin: 45,
      speedMax: 150,
    });
    return true;
  }

  tryPush(dx, solids, blocks) {
    if (this.lockedInSolenoid) return false;
    const prevX = this.x;
    this.x += dx;

    if (this.x < 18) this.x = 18;
    if (this.x + this.w > CANVAS_W - 18) this.x = CANVAS_W - 18 - this.w;

    for (const s of solids) {
      if (CollisionManager.aabb(this, s)) {
        this.x = dx > 0 ? s.x - this.w : s.x + s.w;
      }
    }

    for (const other of blocks) {
      if (other === this) continue;
      if (CollisionManager.aabb(this, other)) {
        this.x = dx > 0 ? other.x - this.w : other.x + other.w;
      }
    }

    return Math.abs(this.x - prevX) > 0.05;
  }

  update(dt, solids, blocks, particles) {
    if (this.flipAnim > 0) this.flipAnim = Math.max(0, this.flipAnim - dt * 3.5);
    if (this.repelFlash > 0) this.repelFlash = Math.max(0, this.repelFlash - dt * 2.5);

    if (this.lockedInSolenoid) {
      this.vx = 0;
      this.vy = 0;
      this.beingPushed = false;
      return;
    }

    this.vy = Math.min(720, this.vy + 1100 * dt);

    if (Math.abs(this.vx) > 1) {
      this.tryPush(this.vx * dt, solids, blocks);
      this.vx *= Math.pow(0.015, dt);
    } else {
      this.vx = 0;
    }

    this.y += this.vy * dt;
    this.onGround = false;
    for (const s of solids) {
      if (CollisionManager.aabb(this, s)) {
        if (this.vy > 0) {
          this.y = s.y - this.h;
          this.vy = 0;
          this.onGround = true;
        } else if (this.vy < 0) {
          this.y = s.y + s.h;
          this.vy = 0;
        }
      }
    }

    if (this.y > CANVAS_H + 30) {
      this.x = this.homeX;
      this.y = this.homeY;
      this.vx = 0;
      this.vy = 0;
      particles.emitBurst(this.x + this.w / 2, this.y + this.h / 2, {
        count: 18,
        color: "#67e8f9",
        speedMin: 40,
        speedMax: 160,
      });
    }
    this.beingPushed = false;
  }

  render(ctx, time) {
    const cx = this.x + this.w / 2;
    const cy = this.y + this.h / 2;
    const isPos = this.polarity === "+";

    const primary = isPos ? "#ff4d6d" : "#38bdf8";
    const fillDark = isPos ? "#4c0f22" : "#0b2948";
    const fillLight = isPos ? "#881337" : "#0e4a78";

    ctx.save();

    if (this.selected && !this.lockedInSolenoid) {
      const pulse = 3 + Math.sin(time * 6) * 1.8;
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      roundRectPath(ctx, this.x - pulse, this.y - pulse, this.w + pulse * 2, this.h + pulse * 2, 10);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.shadowColor = this.repelFlash > 0 ? "#ef4444" : primary;
    ctx.shadowBlur = 14 + this.flipAnim * 16;

    const bodyGrad = ctx.createLinearGradient(this.x, this.y, this.x + this.w, this.y + this.h);
    bodyGrad.addColorStop(0, fillLight);
    bodyGrad.addColorStop(1, fillDark);
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = primary;
    ctx.lineWidth = 2.4;
    roundRectPath(ctx, this.x, this.y, this.w, this.h, 8);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = 1;
    roundRectPath(ctx, this.x + 4, this.y + 4, this.w - 8, this.h - 8, 5);
    ctx.stroke();

    ctx.fillStyle = "#cbd5e1";
    const rivets = [
      [this.x + 7, this.y + 7],
      [this.x + this.w - 7, this.y + 7],
      [this.x + 7, this.y + this.h - 7],
      [this.x + this.w - 7, this.y + this.h - 7],
    ];
    for (const [rx, ry] of rivets) {
      ctx.beginPath();
      ctx.arc(rx, ry, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = isPos ? "#ffe4e6" : "#e0f2fe";
    ctx.font = "900 24px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(isPos ? "+" : "−", cx, cy + 1);

    if (this.lockedInSolenoid) {
      ctx.fillStyle = "#34d399";
      ctx.beginPath();
      ctx.arc(this.x + this.w - 6, this.y + 6, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.polarityLocked) {
      ctx.fillStyle = "#f59e0b";
      ctx.font = "900 9px Consolas, monospace";
      ctx.fillText("🔒", this.x + this.w - 7, this.y + 8);
    }

    ctx.restore();
  }
}

/* ============================================================================
 * 7. PIN-LOCK MECHANISM
 * ============================================================================ */
class PinLock {
  constructor({ x, y, label = "PIN-LOCK" }) {
    this.x = x;
    this.y = y;
    this.label = label;
    this.progress = 0;
    this.locked = false;
    this.slideAnim = 0;
  }

  update(dt, pulseProgress, isLocked) {
    this.progress = pulseProgress;
    this.locked = isLocked;
    const target = isLocked ? 1 : pulseProgress * 0.65;
    this.slideAnim += (target - this.slideAnim) * Math.min(1, dt * 10);
  }

  render(ctx) {
    ctx.save();
    const cx = this.x;
    const cy = this.y;

    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = this.locked ? "#34d399" : "#64748b";
    ctx.lineWidth = 2;
    roundRectPath(ctx, cx - 18, cy - 36, 36, 36, 6);
    ctx.fill();
    ctx.stroke();

    const pinOffset = this.slideAnim * 14;
    ctx.fillStyle = this.locked ? "#34d399" : "#38bdf8";
    ctx.shadowColor = this.locked ? "#34d399" : "#38bdf8";
    ctx.shadowBlur = this.locked ? 12 : 6;
    roundRectPath(ctx, cx - 6, cy - 31 + pinOffset, 12, 18, 3);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.fillStyle = this.locked ? "#34d399" : "#f59e0b";
    ctx.beginPath();
    ctx.arc(cx, cy - 42, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = "700 9px Consolas, monospace";
    ctx.fillStyle = this.locked ? "#6ee7b7" : "#cbd5e1";
    ctx.textAlign = "center";
    ctx.fillText(this.locked ? "LOCKED" : this.label, cx, cy - 50);

    ctx.restore();
  }
}

/* ============================================================================
 * 8. ICE BRIDGE
 * ============================================================================ */
class Bridge {
  constructor({ x, y, w, h = 22, dramaticWave = false }) {
    this.x = x;
    this.y = y;
    this.w = w;
    this.h = h;
    this.dramaticWave = dramaticWave;
    this.active = false;
    this.progress = 0;
    this.waveX = 0;
    this.segments = Math.max(6, Math.round(w / 30));
  }

  activate() {
    this.active = true;
    this.waveX = 0;
  }

  isSolid() {
    return this.active && this.progress >= 0.72;
  }

  getSolidRect() {
    return { x: this.x, y: this.y, w: this.w, h: this.h };
  }

  update(dt, particles) {
    if (!this.active) return;
    if (this.progress < 1) {
      const prev = this.progress;
      this.progress = Math.min(1, this.progress + dt * (this.dramaticWave ? 0.85 : 1.0));
      this.waveX = this.progress;
      if (Math.floor(prev * 12) !== Math.floor(this.progress * 12)) {
        const px = this.x + this.w * this.progress;
        particles.emitBurst(px, this.y + 8, {
          count: this.dramaticWave ? 10 : 6,
          color: this.dramaticWave ? "#c084fc" : "#67e8f9",
          speedMin: 35,
          speedMax: 135,
          gravity: 150,
        });
      }
    }
  }

  render(ctx, time) {
    ctx.save();

    if (!this.active) {
      ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
      ctx.setLineDash([8, 8]);
      ctx.lineWidth = 2;
      ctx.strokeRect(this.x, this.y + 2, this.w, this.h - 4);
      ctx.setLineDash([]);
      ctx.restore();
      return;
    }

    const builtW = this.w * this.progress;
    const segW = this.w / this.segments;

    ctx.strokeStyle = this.dramaticWave ? "rgba(192, 132, 252, 0.9)" : "rgba(168, 85, 247, 0.75)";
    ctx.lineWidth = this.dramaticWave ? 5 : 4;
    ctx.beginPath();
    ctx.moveTo(this.x, this.y + this.h - 3);
    ctx.lineTo(this.x + builtW, this.y + this.h - 3);
    ctx.stroke();

    for (let i = 0; i < this.segments; i++) {
      const sx = this.x + i * segW;
      const segProgress = Math.max(0, Math.min(1, (builtW - i * segW) / segW));
      if (segProgress <= 0) continue;

      const curH = this.h * segProgress;
      const grad = ctx.createLinearGradient(sx, this.y, sx, this.y + curH);
      grad.addColorStop(0, "#cffafe");
      grad.addColorStop(0.45, this.dramaticWave ? "#67e8f9" : "#38bdf8");
      grad.addColorStop(1, this.dramaticWave ? "#6d28d9" : "#0369a1");

      ctx.fillStyle = grad;
      ctx.strokeStyle = "rgba(224, 242, 254, 0.85)";
      ctx.lineWidth = 1.4;
      roundRectPath(ctx, sx + 1, this.y, segW - 2, curH, 4);
      ctx.fill();
      ctx.stroke();

      const shimmer = 0.25 + 0.2 * Math.sin(time * 3 + i * 0.7);
      ctx.fillStyle = `rgba(255, 255, 255, ${shimmer})`;
      ctx.fillRect(sx + 4, this.y + 3, Math.max(2, segW - 10), 4);
    }

    // Traveling energy wave for final/dramatic bridge
    if (this.dramaticWave && this.progress >= 1) {
      const wavePos = ((time * 1.4) % 1) * this.w;
      const waveGrad = ctx.createRadialGradient(
        this.x + wavePos,
        this.y + this.h / 2,
        2,
        this.x + wavePos,
        this.y + this.h / 2,
        42
      );
      waveGrad.addColorStop(0, "rgba(255, 255, 255, 0.85)");
      waveGrad.addColorStop(0.4, "rgba(192, 132, 252, 0.55)");
      waveGrad.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = waveGrad;
      ctx.fillRect(this.x, this.y - 10, this.w, this.h + 20);
    }

    ctx.restore();
  }
}

/* ============================================================================
 * 9. SOLENOID MECHANISM
 * ============================================================================ */
class Solenoid {
  constructor({
    id,
    x,
    y,
    requiredPulses = 3,
    pulseSpeed = 0.85,
    goodWidth = 0.36,
    perfectWidth = 0.12,
    slotOffset = 65,
    snapTolerance = 30,
    requiredLeftPolarity = null,
    requiredRightPolarity = null,
    bridge = null,
    pinLock = null,
    secondaryBridge = null,
    secondaryPinLock = null,
    stepPulseThreshold = 0,
    stages = null,
    requiresSolenoids = null,
  }) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.requiredPulses = requiredPulses;
    this.pulseSpeed = pulseSpeed;
    this.goodWidth = goodWidth;
    this.perfectWidth = perfectWidth;
    this.slotOffset = slotOffset;
    this.snapTolerance = snapTolerance;
    this.requiredLeftPolarity = requiredLeftPolarity;
    this.requiredRightPolarity = requiredRightPolarity;

    this.bridge = bridge;
    this.pinLock = pinLock;
    this.secondaryBridge = secondaryBridge;
    this.secondaryPinLock = secondaryPinLock;
    this.stepPulseThreshold = stepPulseThreshold;
    this.stepUnlocked = false;

    // Multi-stage support (used by Level 5 Central Resonance Solenoid)
    this.stages = stages; // Array of { requiredPulses, pulseSpeed, goodWidth, perfectWidth }
    this.currentStage = 0;
    this.requiresSolenoids = requiresSolenoids; // Array of Solenoid IDs that feed power here
    this.blockFree = Boolean(requiresSolenoids && requiresSolenoids.length > 0);

    if (this.stages && this.stages.length > 0) {
      this.applyStage(0);
    }

    this.slotLeftX = x - slotOffset;
    this.slotRightX = x + slotOffset;
    this.leftBlock = null;
    this.rightBlock = null;

    this.aligned = false;
    this.alignmentAwarded = false;
    this.charging = false;
    this.locked = false;
    this.pulsesCompleted = 0;

    this.cursor = 0.1;
    this.cursorDir = 1;
    this.plungerOffset = 0;
    this.warningFlash = 0;
    this.pulseFlash = 0;
    this.lastFeedback = "";
  }

  applyStage(stageIdx) {
    if (!this.stages || !this.stages[stageIdx]) return;
    const st = this.stages[stageIdx];
    this.currentStage = stageIdx;
    this.requiredPulses = st.requiredPulses;
    this.pulseSpeed = st.pulseSpeed;
    this.goodWidth = st.goodWidth;
    this.perfectWidth = st.perfectWidth;
    this.pulsesCompleted = 0;
  }

  isPowered(allSolenoids) {
    if (!this.requiresSolenoids || this.requiresSolenoids.length === 0) return true;
    return this.requiresSolenoids.every((reqId) => {
      const target = allSolenoids.find((s) => s.id === reqId);
      return target && target.locked;
    });
  }

  isPlayerInRange(player) {
    const pcx = player.x + player.w / 2;
    const pcy = player.y + player.h / 2;
    return Math.abs(pcx - this.x) <= 115 && Math.abs(pcy - (this.y - 35)) <= 105;
  }

  evaluateSlots(blocks, particles, game, allSolenoids) {
    if (this.locked) {
      this.aligned = true;
      return;
    }

    if (this.blockFree) {
      this.aligned = this.isPowered(allSolenoids);
      return;
    }

    let foundLeft = null;
    let foundRight = null;
    let bestLeftDist = Infinity;
    let bestRightDist = Infinity;

    for (const b of blocks) {
      if (b.lockedInSolenoid && b !== this.leftBlock && b !== this.rightBlock) continue;
      if (Math.abs(b.y + b.h - this.y) > 22) continue;

      const bcx = b.x + b.w / 2;
      const dLeft = Math.abs(bcx - this.slotLeftX);
      const dRight = Math.abs(bcx - this.slotRightX);

      if (dLeft <= this.snapTolerance && dLeft < bestLeftDist) {
        bestLeftDist = dLeft;
        foundLeft = b;
      }
      if (dRight <= this.snapTolerance && dRight < bestRightDist && b !== foundLeft) {
        bestRightDist = dRight;
        foundRight = b;
      }
    }

    this.leftBlock = foundLeft;
    this.rightBlock = foundRight;

    // Gentle magnetic snap when close and not actively being pushed away
    if (this.leftBlock && !this.leftBlock.lockedInSolenoid && !this.leftBlock.beingPushed) {
      const targetX = this.slotLeftX - this.leftBlock.w / 2;
      if (Math.abs(this.leftBlock.x - targetX) > 1 && Math.abs(this.leftBlock.x - targetX) < 15) {
        this.leftBlock.x += (targetX - this.leftBlock.x) * 0.12;
      }
    }
    if (this.rightBlock && !this.rightBlock.lockedInSolenoid && !this.rightBlock.beingPushed) {
      const targetX = this.slotRightX - this.rightBlock.w / 2;
      if (Math.abs(this.rightBlock.x - targetX) > 1 && Math.abs(this.rightBlock.x - targetX) < 15) {
        this.rightBlock.x += (targetX - this.rightBlock.x) * 0.12;
      }
    }

    if (this.leftBlock && this.rightBlock) {
      const opposite = this.leftBlock.polarity !== this.rightBlock.polarity;
      const leftMatch = !this.requiredLeftPolarity || this.leftBlock.polarity === this.requiredLeftPolarity;
      const rightMatch = !this.requiredRightPolarity || this.rightBlock.polarity === this.requiredRightPolarity;

      if (opposite && leftMatch && rightMatch) {
        this.aligned = true;
        if (!this.alignmentAwarded) {
          this.alignmentAwarded = true;
          game.addScore(50);
          particles.emitBurst(this.x, this.y - 36, {
            count: 16,
            color: "#a855f7",
            speedMin: 40,
            speedMax: 150,
          });
        }
      } else {
        this.aligned = false;
        this.charging = false;
        if (!opposite) {
          this.leftBlock.repelFlash = 0.5;
          this.rightBlock.repelFlash = 0.5;
        }
      }
    } else {
      this.aligned = false;
      this.charging = false;
    }
  }

  tryStartCharging(audio, particles, game, allSolenoids) {
    if (this.locked) return { ok: false, reason: "Already locked." };

    if (this.blockFree) {
      if (!this.isPowered(allSolenoids)) {
        this.warningFlash = 0.8;
        audio.playError();
        return { ok: false, reason: "Lock Solenoid Towers 1 & 2 first to power the Central Core!" };
      }
      if (this.charging) {
        this.charging = false;
        return { ok: true, toggledOff: true };
      }
      this.charging = true;
      audio.playSolenoidCharge();
      particles.emitWave(this.x, this.y - 54, "#a855f7", 85, 0.5);
      return { ok: true, toggledOff: false };
    }

    if (!this.leftBlock || !this.rightBlock) {
      this.warningFlash = 0.8;
      audio.playError();
      particles.emitBurst(this.x, this.y - 36, { count: 10, color: "#f43f5e" });
      return { ok: false, reason: "Place magnetic blocks in both left and right slots!" };
    }

    if (this.leftBlock.polarity === this.rightBlock.polarity) {
      this.warningFlash = 1.0;
      audio.playError();
      game.addScore(-10);
      game.mistakes += 1;
      this.leftBlock.vx = -140;
      this.rightBlock.vx = 140;
      particles.emitBurst(this.x, this.y - 32, { count: 14, color: "#f43f5e" });
      return { ok: false, reason: "Same polarity repels! Flip a block [Q] or reposition (-10 pts)." };
    }

    if (
      (this.requiredLeftPolarity && this.leftBlock.polarity !== this.requiredLeftPolarity) ||
      (this.requiredRightPolarity && this.rightBlock.polarity !== this.requiredRightPolarity)
    ) {
      this.warningFlash = 1.0;
      audio.playError();
      game.addScore(-10);
      game.mistakes += 1;
      particles.emitBurst(this.x, this.y - 32, { count: 14, color: "#f59e0b" });
      return {
        ok: false,
        reason: `Slots require (${this.requiredLeftPolarity}) Left & (${this.requiredRightPolarity}) Right! (-10 pts)`,
      };
    }

    if (this.charging) {
      this.charging = false;
      return { ok: true, toggledOff: true };
    }

    this.leftBlock.x = this.slotLeftX - this.leftBlock.w / 2;
    this.rightBlock.x = this.slotRightX - this.rightBlock.w / 2;
    this.charging = true;
    audio.playSolenoidCharge();
    particles.emitWave(this.x, this.y - 52, "#a855f7", 75, 0.45);
    return { ok: true, toggledOff: false };
  }

  triggerPulse(audio, particles, game) {
    if (!this.charging || this.locked) return null;

    const dist = Math.abs(this.cursor - 0.5);
    const perfectHalf = this.perfectWidth / 2;
    const goodHalf = this.goodWidth / 2;

    if (dist <= perfectHalf) {
      this.pulsesCompleted += 1;
      this.plungerOffset = 14;
      this.pulseFlash = 1.0;
      this.lastFeedback = "PERFECT";
      game.successfulPulses += 1;
      game.perfectPulses += 1;
      game.addScore(100);
      game.energyManager.consumePulse("PERFECT");
      audio.playPulse("PERFECT");
      particles.emitWave(this.x, this.y - 54, "#facc15", 125, 0.6);
      particles.emitBurst(this.x, this.y - 54, { count: 22, color: "#facc15", speedMax: 220 });
      this.checkProgress(audio, particles, game);
      return { rating: "PERFECT", points: 100 };
    }

    if (dist <= goodHalf) {
      this.pulsesCompleted += 1;
      this.plungerOffset = 10;
      this.pulseFlash = 0.8;
      this.lastFeedback = "GOOD";
      game.successfulPulses += 1;
      game.addScore(60);
      game.energyManager.consumePulse("GOOD");
      audio.playPulse("GOOD");
      particles.emitWave(this.x, this.y - 54, "#38bdf8", 105, 0.5);
      particles.emitBurst(this.x, this.y - 54, { count: 15, color: "#38bdf8", speedMax: 180 });
      this.checkProgress(audio, particles, game);
      return { rating: "GOOD", points: 60 };
    }

    // MISS
    this.warningFlash = 0.9;
    this.lastFeedback = "MISS";
    game.mistakes += 1;
    game.addScore(-20);
    game.energyManager.consumePulse("MISS");
    audio.playPulse("MISS");
    particles.emitBurst(this.x, this.y - 54, { count: 14, color: "#f43f5e", speedMax: 170 });
    return { rating: "MISS", points: -20 };
  }

  checkProgress(audio, particles, game) {
    // Two-step bridge support (Levels 2 & 3)
    if (
      this.stepPulseThreshold > 0 &&
      !this.stepUnlocked &&
      this.pulsesCompleted >= this.stepPulseThreshold &&
      this.pulsesCompleted < this.requiredPulses
    ) {
      this.stepUnlocked = true;
      if (this.bridge && !this.bridge.active) {
        this.bridge.activate();
        audio.playBridgeActivate();
        game.addScore(200);
        particles.emitBurst(this.bridge.x + 20, this.bridge.y, {
          count: 20,
          color: "#67e8f9",
          speedMax: 190,
        });
        game.showTransient("Step 1 Bridge Extended! Complete remaining pulses for Section 2!", 2.4);
      }
      if (this.pinLock && this.secondaryPinLock) {
        // First pin-lock locks immediately on Step 1
        this.pinLock.update(0.1, 1, true);
        audio.playPinLock();
        game.successfulLocks += 1;
        game.addScore(150);
      }
    }

    if (this.pulsesCompleted >= this.requiredPulses) {
      // Multi-stage progression (Level 5)
      if (this.stages && this.currentStage < this.stages.length - 1) {
        const nextStage = this.currentStage + 1;
        this.applyStage(nextStage);
        audio.playPinLock();
        game.addScore(150);
        game.successfulLocks += 1;
        particles.emitWave(this.x, this.y - 54, "#34d399", 145, 0.7);
        game.showTransient(
          `Stage ${nextStage} Complete! Stage ${nextStage + 1} Pulse Speed Increased!`,
          2.5
        );
        return;
      }

      // Final lock for this solenoid
      this.locked = true;
      this.charging = false;
      if (this.leftBlock) this.leftBlock.lockedInSolenoid = true;
      if (this.rightBlock) this.rightBlock.lockedInSolenoid = true;

      audio.playPinLock();
      game.successfulLocks += 1;
      game.addScore(150);

      if (this.secondaryBridge) {
        if (this.bridge && !this.bridge.active) {
          this.bridge.activate();
        }
        this.secondaryBridge.activate();
        audio.playBridgeActivate();
        game.addScore(200);
        particles.emitWave(
          (this.secondaryPinLock || this.pinLock).x,
          (this.secondaryPinLock || this.pinLock).y - 20,
          "#34d399",
          140,
          0.7
        );
      } else if (this.bridge) {
        this.bridge.activate();
        audio.playBridgeActivate();
        game.addScore(200);
        particles.emitWave(this.pinLock.x, this.pinLock.y - 20, "#34d399", 135, 0.7);
        particles.emitBurst(this.bridge.x + 20, this.bridge.y, {
          count: 26,
          color: "#67e8f9",
          speedMax: 210,
        });
      } else if (this.pinLock) {
        particles.emitWave(this.pinLock.x, this.pinLock.y - 20, "#34d399", 135, 0.7);
        game.showTransient("Tower Solenoid Locked! Central Resonance Core Energized!", 2.4);
      }
    }
  }

  update(dt, player, blocks, particles, game, allSolenoids) {
    if (this.warningFlash > 0) this.warningFlash = Math.max(0, this.warningFlash - dt * 2.2);
    if (this.pulseFlash > 0) this.pulseFlash = Math.max(0, this.pulseFlash - dt * 2.4);
    if (this.plungerOffset > 0) this.plungerOffset = Math.max(0, this.plungerOffset - dt * 32);

    this.evaluateSlots(blocks, particles, game, allSolenoids);

    if (this.charging && !this.isPlayerInRange(player)) {
      this.charging = false;
    }

    if (this.charging && !this.locked) {
      this.cursor += this.cursorDir * this.pulseSpeed * dt * 2;
      if (this.cursor >= 1) {
        this.cursor = 1;
        this.cursorDir = -1;
      } else if (this.cursor <= 0) {
        this.cursor = 0;
        this.cursorDir = 1;
      }
    }

    if (this.pinLock) {
      if (this.secondaryPinLock && this.stepPulseThreshold > 0) {
        const step1Locked = this.stepUnlocked || this.locked;
        const step1Prog = Math.min(1, this.pulsesCompleted / this.stepPulseThreshold);
        this.pinLock.update(dt, step1Prog, step1Locked);

        const step2Rem = Math.max(1, this.requiredPulses - this.stepPulseThreshold);
        const step2Prog = this.stepUnlocked
          ? Math.max(0, Math.min(1, (this.pulsesCompleted - this.stepPulseThreshold) / step2Rem))
          : 0;
        this.secondaryPinLock.update(dt, step2Prog, this.locked);
      } else {
        this.pinLock.update(dt, this.pulsesCompleted / this.requiredPulses, this.locked);
      }
    }
  }

  render(ctx, time, player, allSolenoids) {
    ctx.save();

    // Conduit line linking solenoid to PinLock
    if (this.pinLock) {
      ctx.strokeStyle = this.locked
        ? "#34d399"
        : this.charging
        ? "#a855f7"
        : "rgba(56, 189, 248, 0.35)";
      ctx.lineWidth = this.locked || this.charging ? 3.5 : 2;
      ctx.beginPath();
      ctx.moveTo(this.x, this.y - 8);
      ctx.lineTo(this.pinLock.x, this.y - 8);
      ctx.lineTo(this.pinLock.x, this.pinLock.y - 10);
      ctx.stroke();
    }

    if (!this.blockFree) {
      const renderSlot = (sx, block, reqPol) => {
        const hasValid = block && this.aligned;
        const hasSameError = this.leftBlock && this.rightBlock && !this.aligned;
        ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
        ctx.strokeStyle = hasSameError
          ? "#f43f5e"
          : hasValid
          ? "#a855f7"
          : reqPol === "+"
          ? "rgba(255, 77, 109, 0.72)"
          : reqPol === "-"
          ? "rgba(56, 189, 248, 0.72)"
          : "rgba(103, 232, 249, 0.55)";
        ctx.lineWidth = 2;
        roundRectPath(ctx, sx - 25, this.y - 6, 50, 8, 3);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx - 23, this.y - 14);
        ctx.lineTo(sx - 23, this.y - 6);
        ctx.moveTo(sx + 23, this.y - 14);
        ctx.lineTo(sx + 23, this.y - 6);
        ctx.stroke();

        if (reqPol) {
          ctx.font = "900 11px Consolas, monospace";
          ctx.textAlign = "center";
          ctx.fillStyle = reqPol === "+" ? "#ff758f" : "#7dd3fc";
          ctx.fillText(reqPol === "+" ? "+" : "−", sx, this.y - 17);
        }
      };
      renderSlot(this.slotLeftX, this.leftBlock, this.requiredLeftPolarity);
      renderSlot(this.slotRightX, this.rightBlock, this.requiredRightPolarity);

      // Gantry Archway
      const archY = this.y - 82;
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(this.slotLeftX - 34, this.y);
      ctx.lineTo(this.slotLeftX - 34, archY + 14);
      ctx.lineTo(this.slotRightX + 34, archY + 14);
      ctx.lineTo(this.slotRightX + 34, this.y);
      ctx.stroke();
    } else {
      // Central Resonance Tower Pillar (Level 5)
      ctx.fillStyle = "#1e293b";
      ctx.strokeStyle = this.locked ? "#34d399" : this.aligned ? "#c084fc" : "#475569";
      ctx.lineWidth = 2.5;
      roundRectPath(ctx, this.x - 16, this.y - 82, 32, 82, 5);
      ctx.fill();
      ctx.stroke();
    }

    const archY = this.y - 82;
    const coilW = 54;
    const coilH = 38;
    const coilX = this.x - coilW / 2;
    const coilY = archY - 4;

    if (this.warningFlash > 0) {
      ctx.shadowColor = "#f43f5e";
      ctx.shadowBlur = 22;
    } else if (this.charging || this.locked) {
      ctx.shadowColor = this.locked ? "#34d399" : "#a855f7";
      ctx.shadowBlur = 18 + Math.sin(time * 8) * 5;
    }

    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = this.locked
      ? "#34d399"
      : this.warningFlash > 0
      ? "#f43f5e"
      : this.aligned
      ? "#c084fc"
      : "#38bdf8";
    ctx.lineWidth = 2.4;
    roundRectPath(ctx, coilX, coilY, coilW, coilH, 8);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    for (let i = 0; i < 5; i++) {
      const wx = coilX + 8 + i * 9;
      ctx.fillStyle = this.charging ? "#c084fc" : this.locked ? "#34d399" : "#38bdf8";
      roundRectPath(ctx, wx, coilY + 5, 5, coilH - 10, 2);
      ctx.fill();
    }

    // Animated Central Plunger
    const plungerY = coilY - 12 + this.plungerOffset + (this.locked ? 10 : 0);
    ctx.fillStyle = "#e2e8f0";
    ctx.strokeStyle = "#67e8f9";
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, this.x - 8, plungerY, 16, 18, 3);
    ctx.fill();
    ctx.stroke();

    // Energy arcs
    if (!this.blockFree && this.aligned && this.leftBlock && this.rightBlock) {
      ctx.strokeStyle = this.locked ? "rgba(52, 211, 153, 0.75)" : "rgba(192, 132, 252, 0.85)";
      ctx.lineWidth = 2.2;
      const jitter = Math.sin(time * 24) * 3;
      ctx.beginPath();
      ctx.moveTo(this.slotLeftX, this.y - 24);
      ctx.quadraticCurveTo(this.x - 24, this.y - 54 + jitter, this.x, coilY + coilH);
      ctx.moveTo(this.slotRightX, this.y - 24);
      ctx.quadraticCurveTo(this.x + 24, this.y - 54 - jitter, this.x, coilY + coilH);
      ctx.stroke();
    }

    // Diegetic Rhythm Pulse Gauge
    if (this.charging && !this.locked) {
      const barW = 130;
      const barH = 12;
      const bx = this.x - barW / 2;
      const by = archY - 34;

      ctx.fillStyle = "rgba(5, 14, 30, 0.92)";
      ctx.strokeStyle = "#a855f7";
      ctx.lineWidth = 1.6;
      roundRectPath(ctx, bx - 4, by - 4, barW + 8, barH + 8, 6);
      ctx.fill();
      ctx.stroke();

      const gw = barW * this.goodWidth;
      ctx.fillStyle = "rgba(56, 189, 248, 0.45)";
      ctx.fillRect(bx + (barW - gw) / 2, by, gw, barH);

      const pw = barW * this.perfectWidth;
      ctx.fillStyle = "rgba(250, 204, 21, 0.88)";
      ctx.fillRect(bx + (barW - pw) / 2, by, pw, barH);

      const cx = bx + this.cursor * barW;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(cx - 2.5, by - 3, 5, barH + 6);
    }

    // World-space prompt
    if (!this.locked && this.isPlayerInRange(player)) {
      ctx.font = "800 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = this.charging ? "#facc15" : this.aligned ? "#e9d5ff" : "#94b8d8";
      let label = "ALIGN (+) AND (−) BLOCKS";
      if (this.blockFree) {
        label = !this.isPowered(allSolenoids)
          ? "LOCK TOWERS 1 & 2 FIRST"
          : this.charging
          ? `STAGE ${this.currentStage + 1}/${this.stages.length} — [X] IN ZONE!`
          : "PRESS [E] FOR FINAL SEQUENCE";
      } else if (this.charging) {
        label = "PRESS [X] IN ZONE!";
      } else if (this.aligned) {
        label = "PRESS [E] TO CHARGE";
      }
      ctx.fillText(label, this.x, archY - 46);
    }

    // Pulse pips above coil
    for (let i = 0; i < this.requiredPulses; i++) {
      const px = this.x - ((this.requiredPulses - 1) * 14) / 2 + i * 14;
      const py = archY - 18;
      ctx.fillStyle = i < this.pulsesCompleted ? "#34d399" : "#0f172a";
      ctx.strokeStyle = i < this.pulsesCompleted ? "#ffffff" : "#64748b";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }
}

/* ============================================================================
 * 10. MOVING SNOW CORNICE HAZARD
 * ============================================================================ */
class SnowCornice {
  constructor({
    x,
    y,
    w = 58,
    h = 34,
    minX,
    maxX,
    baseSpeed = 145,
    pauseDuration = 0.9,
    pattern = "patrol", // "patrol" | "surge" | "oscillate"
  }) {
    this.x = x;
    this.y = y;
    this.baseY = y;
    this.w = w;
    this.h = h;
    this.minX = minX;
    this.maxX = maxX;
    this.baseSpeed = baseSpeed;
    this.pauseDuration = pauseDuration;
    this.pattern = pattern;

    this.dir = 1;
    this.pauseTimer = 0.7;
    this.speedPhase = Math.random() * Math.PI * 2;
    this.warningActive = true;
  }

  update(dt, particles, audio) {
    this.speedPhase += dt * 2.6;

    if (this.pattern === "oscillate") {
      this.y = this.baseY + Math.sin(this.speedPhase * 1.1) * 14;
    }

    if (this.pauseTimer > 0) {
      this.pauseTimer -= dt;
      this.warningActive = true;
      if (Math.random() < 0.48) {
        const emitX = this.dir > 0 ? this.x + this.w : this.x;
        particles.emitBurst(emitX, this.y + this.h / 2, {
          count: 2,
          color: "#fbbf24",
          speedMin: 25,
          speedMax: 75,
          sizeMin: 2,
          sizeMax: 3.5,
          lifeMin: 0.2,
          lifeMax: 0.4,
          gravity: 40,
        });
      }
      return;
    }

    this.warningActive = false;
    let speedMultiplier = 0.72 + 0.55 * (0.5 + 0.5 * Math.sin(this.speedPhase));
    if (this.pattern === "surge") {
      speedMultiplier = 1.25 + 0.45 * Math.max(0, Math.sin(this.speedPhase * 1.5));
    }

    const vx = this.dir * this.baseSpeed * speedMultiplier;
    this.x += vx * dt;

    if (Math.random() < 0.3) {
      particles.emitBurst(this.x + this.w / 2, this.y + this.h - 4, {
        count: 1,
        color: "#e0f2fe",
        speedMin: 15,
        speedMax: 50,
        sizeMin: 2,
        sizeMax: 4,
        lifeMin: 0.2,
        lifeMax: 0.45,
        gravity: 80,
      });
    }

    if (this.x >= this.maxX - this.w) {
      this.x = this.maxX - this.w;
      this.dir = -1;
      this.pauseTimer = this.pauseDuration;
      audio.playCorniceMove();
    } else if (this.x <= this.minX) {
      this.x = this.minX;
      this.dir = 1;
      this.pauseTimer = this.pauseDuration;
      audio.playCorniceMove();
    }
  }

  render(ctx, time) {
    ctx.save();

    // Patrol track indicator
    ctx.strokeStyle = "rgba(244, 63, 94, 0.28)";
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(this.minX, this.baseY + this.h / 2);
    ctx.lineTo(this.maxX, this.baseY + this.h / 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Flashing warning lights at track endpoints
    const lightBlink = 0.4 + 0.6 * Math.abs(Math.sin(time * 9));
    for (const lx of [this.minX + 4, this.maxX - 4]) {
      ctx.fillStyle = this.warningActive
        ? `rgba(250, 204, 21, ${lightBlink})`
        : "rgba(244, 63, 94, 0.45)";
      ctx.beginPath();
      ctx.arc(lx, this.baseY + this.h / 2, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Collision boundary
    ctx.strokeStyle = this.warningActive
      ? `rgba(250, 204, 21, ${0.55 + 0.35 * Math.sin(time * 12)})`
      : "rgba(251, 113, 133, 0.78)";
    ctx.lineWidth = 1.8;
    roundRectPath(ctx, this.x - 2, this.y - 2, this.w + 4, this.h + 4, 8);
    ctx.stroke();

    // Jagged snow cornice mass
    const grad = ctx.createLinearGradient(this.x, this.y, this.x, this.y + this.h);
    grad.addColorStop(0, "#f8fafc");
    grad.addColorStop(0.55, "#bae6fd");
    grad.addColorStop(1, "#38bdf8");

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(this.x + 6, this.y + this.h);
    ctx.lineTo(this.x, this.y + this.h * 0.55);
    ctx.lineTo(this.x + this.w * 0.22, this.y + 4);
    ctx.lineTo(this.x + this.w * 0.48, this.y + 10);
    ctx.lineTo(this.x + this.w * 0.7, this.y);
    ctx.lineTo(this.x + this.w, this.y + this.h * 0.45);
    ctx.lineTo(this.x + this.w - 5, this.y + this.h);
    ctx.closePath();
    ctx.fill();

    // Countdown ring/bar during warning pause
    if (this.warningActive && this.pauseDuration > 0) {
      const ratio = Math.max(0, Math.min(1, this.pauseTimer / this.pauseDuration));
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.fillRect(this.x + 4, this.y - 11, this.w - 8, 5);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(this.x + 4, this.y - 11, (this.w - 8) * (1 - ratio), 5);
    }

    ctx.fillStyle = this.warningActive ? "#f59e0b" : "#e11d48";
    ctx.font = "900 11px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(this.dir > 0 ? "⚠ ▶" : "◀ ⚠", this.x + this.w / 2, this.y + this.h * 0.68);

    ctx.restore();
  }
}

/* ============================================================================
 * 11. FALLING ICE HAZARD (Levels 4 & 5)
 * ============================================================================ */
class FallingIce {
  constructor({ x, ceilingY = 36, w = 26, h = 40, triggerRadius = 95, cooldown = 3.2 }) {
    this.x = x;
    this.ceilingY = ceilingY;
    this.y = ceilingY;
    this.w = w;
    this.h = h;
    this.triggerRadius = triggerRadius;
    this.cooldown = cooldown;
    this.state = "hanging"; // "hanging" | "warning" | "falling" | "respawning"
    this.timer = 0;
    this.vy = 0;
  }

  update(dt, player, solids, particles, audio) {
    if (this.state === "hanging") {
      const pcx = player.x + player.w / 2;
      const icx = this.x + this.w / 2;
      if (Math.abs(pcx - icx) <= this.triggerRadius && player.y > this.ceilingY) {
        this.state = "warning";
        this.timer = 0.75;
        audio.playIceCrack();
      }
    } else if (this.state === "warning") {
      this.timer -= dt;
      if (Math.random() < 0.4) {
        particles.emitBurst(this.x + this.w / 2, this.y + this.h, {
          count: 1,
          color: "#bae6fd",
          speedMin: 15,
          speedMax: 45,
          sizeMin: 1.5,
          sizeMax: 3,
          lifeMin: 0.25,
          lifeMax: 0.45,
          gravity: 220,
        });
      }
      if (this.timer <= 0) {
        this.state = "falling";
        this.vy = 120;
      }
    } else if (this.state === "falling") {
      this.vy = Math.min(780, this.vy + 1150 * dt);
      this.y += this.vy * dt;

      let impacted = false;
      for (const s of solids) {
        if (CollisionManager.aabb(this, s)) {
          impacted = true;
          break;
        }
      }
      if (impacted || this.y > CANVAS_H) {
        particles.emitBurst(this.x + this.w / 2, this.y + this.h / 2, {
          count: 16,
          color: "#e0f2fe",
          speedMin: 50,
          speedMax: 180,
          gravity: 280,
        });
        audio.playIceCrack();
        this.state = "respawning";
        this.timer = this.cooldown;
        this.y = this.ceilingY;
        this.vy = 0;
      }
    } else if (this.state === "respawning") {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.state = "hanging";
      }
    }
  }

  canHurtPlayer() {
    return this.state === "falling";
  }

  render(ctx, time) {
    if (this.state === "respawning") return;
    ctx.save();

    const shake = this.state === "warning" ? Math.sin(time * 45) * 2.5 : 0;
    const dx = this.x + shake;

    // Telegraph laser/warning line below icicle
    if (this.state === "warning") {
      ctx.strokeStyle = "rgba(250, 204, 21, 0.45)";
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(this.x + this.w / 2, this.y + this.h);
      ctx.lineTo(this.x + this.w / 2, 540);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const grad = ctx.createLinearGradient(dx, this.y, dx, this.y + this.h);
    grad.addColorStop(0, "#7dd3fc");
    grad.addColorStop(0.6, "#bae6fd");
    grad.addColorStop(1, "#ffffff");

    ctx.fillStyle = grad;
    ctx.strokeStyle = this.state === "warning" ? "#facc15" : "#38bdf8";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(dx, this.y);
    ctx.lineTo(dx + this.w, this.y);
    ctx.lineTo(dx + this.w * 0.72, this.y + this.h * 0.65);
    ctx.lineTo(dx + this.w * 0.5, this.y + this.h);
    ctx.lineTo(dx + this.w * 0.25, this.y + this.h * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }
}

/* ============================================================================
 * 12. LEVEL MANAGER (5 Distinct Levels)
 * ============================================================================ */
class LevelManager {
  static buildLevel(levelNum) {
    switch (levelNum) {
      case 1:
        return this.buildLevel1();
      case 2:
        return this.buildLevel2();
      case 3:
        return this.buildLevel3();
      case 4:
        return this.buildLevel4();
      case 5:
        return this.buildLevel5();
      default:
        return this.buildLevel1();
    }
  }

  static makePlatform(cfg) {
    if (!cfg.unstable) return cfg;
    return {
      ...cfg,
      state: "intact", // "intact" | "cracking" | "collapsed"
      crackTimer: 1.15,
      respawnTimer: 2.8,
      crackDuration: 1.15,
      respawnDuration: 2.8,
    };
  }

  static buildLevel1() {
    const solids = [
      { x: 0, y: 520, w: 690, h: 200, style: "lab" },
      { x: 105, y: 450, w: 145, h: 22, style: "ice" },
      { x: 1010, y: 520, w: 270, h: 200, style: "lab" },
    ].map((p) => this.makePlatform(p));

    const crevasses = [{ x: 690, y: 520, w: 320, h: 200 }];
    const bridge1 = new Bridge({ x: 686, y: 520, w: 328, h: 22 });
    const pinLock1 = new PinLock({ x: 655, y: 520 });

    const solenoid1 = new Solenoid({
      id: 1,
      x: 385,
      y: 520,
      requiredPulses: 3,
      pulseSpeed: 0.74,
      goodWidth: 0.38,
      perfectWidth: 0.14,
      slotOffset: 65,
      snapTolerance: 32,
      bridge: bridge1,
      pinLock: pinLock1,
    });

    const blocks = [
      new MagneticBlock({ id: "B1", x: 160, y: 408, polarity: "+", homeX: 160, homeY: 408 }),
      new MagneticBlock({ id: "B2", x: 525, y: 478, polarity: "+", homeX: 525, homeY: 478 }),
    ];

    const energyManager = new MagneticEnergyManager({
      initialEnergy: 100,
      pulseCost: 0,
      missCost: 6,
      limited: false,
      crystals: [{ x: 215, y: 414, value: 25 }],
    });

    return {
      levelNum: 1,
      title: "Frozen Awakening",
      difficulty: "Easy / Tutorial",
      theme: "lab",
      windX: 10,
      stormMode: false,
      playerSpawn: { x: 45, y: 470 },
      solids,
      crevasses,
      bridges: [bridge1],
      pinLocks: [pinLock1],
      solenoids: [solenoid1],
      blocks,
      cornices: [],
      fallingIce: [],
      energyManager,
      exitGate: { x: 1165, y: 430, w: 54, h: 90 },
    };
  }

  static buildLevel2() {
    const solids = [
      { x: 0, y: 540, w: 520, h: 180, style: "glacier" },
      { x: 80, y: 460, w: 195, h: 20, style: "ice" },
      { x: 740, y: 540, w: 110, h: 180, style: "glacier" },
      { x: 1070, y: 540, w: 210, h: 180, style: "glacier" },
    ].map((p) => this.makePlatform(p));

    const crevasses = [
      { x: 520, y: 540, w: 220, h: 180 },
      { x: 850, y: 540, w: 220, h: 180 },
    ];

    const bridge1 = new Bridge({ x: 516, y: 540, w: 228, h: 22 });
    const bridge2 = new Bridge({ x: 846, y: 540, w: 228, h: 22 });
    const pinLock1 = new PinLock({ x: 492, y: 540, label: "LOCK-1" });
    const pinLock2 = new PinLock({ x: 824, y: 540, label: "LOCK-2" });

    // Solenoid requires (+) on Left and (-) on Right; 4 pulses with 2-step bridge activation!
    const solenoid1 = new Solenoid({
      id: 1,
      x: 310,
      y: 540,
      requiredPulses: 4,
      pulseSpeed: 1.0,
      goodWidth: 0.32,
      perfectWidth: 0.11,
      slotOffset: 62,
      snapTolerance: 34,
      requiredLeftPolarity: "+",
      requiredRightPolarity: "-",
      bridge: bridge1,
      pinLock: pinLock1,
      secondaryBridge: bridge2,
      secondaryPinLock: pinLock2,
      stepPulseThreshold: 2,
    });

    // 3 magnetic blocks: player must reposition blocks into the (+) Left & (-) Right slots
    const blocks = [
      new MagneticBlock({ id: "B1", x: 85, y: 498, polarity: "+", homeX: 85, homeY: 498, polarityLocked: true }),
      new MagneticBlock({ id: "B2", x: 455, y: 498, polarity: "+", homeX: 455, homeY: 498 }),
      new MagneticBlock({ id: "B3", x: 135, y: 418, polarity: "-", homeX: 135, homeY: 418, polarityLocked: true }),
    ];

    const energyManager = new MagneticEnergyManager({
      initialEnergy: 100,
      pulseCost: 4,
      missCost: 12,
      limited: false,
      crystals: [
        { x: 215, y: 422, value: 25 },
        { x: 785, y: 500, value: 25 },
      ],
    });

    return {
      levelNum: 2,
      title: "Crevasse Crossing",
      difficulty: "Easy-Medium",
      theme: "glacier",
      windX: -24,
      stormMode: false,
      playerSpawn: { x: 28, y: 490 },
      solids,
      crevasses,
      bridges: [bridge1, bridge2],
      pinLocks: [pinLock1, pinLock2],
      solenoids: [solenoid1],
      blocks,
      cornices: [],
      fallingIce: [],
      energyManager,
      exitGate: { x: 1175, y: 450, w: 54, h: 90 },
    };
  }

  static buildLevel3() {
    const solids = [
      { x: 0, y: 540, w: 500, h: 180, style: "glacier" },
      { x: 52, y: 456, w: 115, h: 20, style: "ice" },
      { x: 375, y: 456, w: 115, h: 20, style: "ice" },
      { x: 720, y: 540, w: 230, h: 180, style: "glacier" },
      // Narrow passage overhang on Central Ridge
      { x: 760, y: 410, w: 155, h: 35, style: "glacier" },
      { x: 1165, y: 540, w: 115, h: 180, style: "glacier" },
    ].map((p) => this.makePlatform(p));

    const crevasses = [
      { x: 500, y: 540, w: 220, h: 180 },
      { x: 950, y: 540, w: 215, h: 180 },
    ];

    const bridge1 = new Bridge({ x: 496, y: 540, w: 228, h: 22 });
    const bridge2 = new Bridge({ x: 946, y: 540, w: 223, h: 22 });
    const pinLock1 = new PinLock({ x: 472, y: 540, label: "LOCK-1" });
    const pinLock2 = new PinLock({ x: 924, y: 540, label: "LOCK-2" });

    const solenoid1 = new Solenoid({
      id: 1,
      x: 272,
      y: 540,
      requiredPulses: 5,
      pulseSpeed: 1.24,
      goodWidth: 0.28,
      perfectWidth: 0.095,
      slotOffset: 58,
      snapTolerance: 26,
      bridge: bridge1,
      pinLock: pinLock1,
      secondaryBridge: bridge2,
      secondaryPinLock: pinLock2,
      stepPulseThreshold: 2,
    });

    const blocks = [
      new MagneticBlock({ id: "B1", x: 90, y: 414, polarity: "+", homeX: 90, homeY: 414 }),
      new MagneticBlock({ id: "B2", x: 410, y: 414, polarity: "+", homeX: 410, homeY: 414 }),
    ];

    const cornices = [
      new SnowCornice({
        x: 135,
        y: 506,
        w: 54,
        h: 34,
        minX: 115,
        maxX: 460,
        baseSpeed: 135,
        pauseDuration: 1.15,
        pattern: "patrol",
      }),
      new SnowCornice({
        x: 735,
        y: 506,
        w: 58,
        h: 34,
        minX: 725,
        maxX: 942,
        baseSpeed: 145,
        pauseDuration: 1.2,
        pattern: "surge",
      }),
    ];

    const energyManager = new MagneticEnergyManager({
      initialEnergy: 100,
      pulseCost: 5,
      missCost: 14,
      limited: false,
      crystals: [
        { x: 100, y: 418, value: 25 },
        { x: 830, y: 495, value: 25 },
      ],
    });

    return {
      levelNum: 3,
      title: "Shearing Front",
      difficulty: "Medium",
      theme: "shearing",
      windX: -48,
      stormMode: true,
      playerSpawn: { x: 18, y: 490 },
      solids,
      crevasses,
      bridges: [bridge1, bridge2],
      pinLocks: [pinLock1, pinLock2],
      solenoids: [solenoid1],
      blocks,
      cornices,
      fallingIce: [],
      energyManager,
      exitGate: { x: 1196, y: 450, w: 54, h: 90 },
    };
  }

  static buildLevel4() {
    const solids = [
      { x: 0, y: 540, w: 380, h: 180, style: "cave" },
      { x: 35, y: 458, w: 115, h: 20, style: "ice" },
      { x: 280, y: 452, w: 92, h: 20, style: "unstable", unstable: true },
      { x: 595, y: 540, w: 355, h: 180, style: "cave" },
      { x: 645, y: 452, w: 100, h: 20, style: "unstable", unstable: true },
      { x: 845, y: 456, w: 100, h: 20, style: "ice" },
      { x: 1160, y: 540, w: 120, h: 180, style: "cave" },
    ].map((p) => this.makePlatform(p));

    const crevasses = [
      { x: 380, y: 540, w: 215, h: 180 },
      { x: 950, y: 540, w: 210, h: 180 },
    ];

    const bridge1 = new Bridge({ x: 376, y: 540, w: 223, h: 22 });
    const pinLock1 = new PinLock({ x: 356, y: 540, label: "LOCK-1" });
    const solenoid1 = new Solenoid({
      id: 1,
      x: 205,
      y: 540,
      requiredPulses: 3,
      pulseSpeed: 1.32,
      goodWidth: 0.25,
      perfectWidth: 0.085,
      slotOffset: 56,
      snapTolerance: 24,
      bridge: bridge1,
      pinLock: pinLock1,
    });

    const bridge2 = new Bridge({ x: 946, y: 540, w: 218, h: 22 });
    const pinLock2 = new PinLock({ x: 926, y: 540, label: "LOCK-2" });
    const solenoid2 = new Solenoid({
      id: 2,
      x: 775,
      y: 540,
      requiredPulses: 4,
      pulseSpeed: 1.42,
      goodWidth: 0.24,
      perfectWidth: 0.08,
      slotOffset: 56,
      snapTolerance: 24,
      requiredLeftPolarity: "+",
      requiredRightPolarity: "-",
      bridge: bridge2,
      pinLock: pinLock2,
    });

    const blocks = [
      new MagneticBlock({ id: "B1", x: 65, y: 416, polarity: "+", homeX: 65, homeY: 416, polarityLocked: true }),
      new MagneticBlock({ id: "B2", x: 315, y: 498, polarity: "+", homeX: 315, homeY: 498 }),
      new MagneticBlock({ id: "B3", x: 615, y: 498, polarity: "-", homeX: 615, homeY: 498, polarityLocked: true }),
      new MagneticBlock({ id: "B4", x: 878, y: 414, polarity: "-", homeX: 878, homeY: 414 }),
    ];

    const cornices = [
      new SnowCornice({
        x: 620,
        y: 506,
        w: 54,
        h: 34,
        minX: 604,
        maxX: 938,
        baseSpeed: 152,
        pauseDuration: 0.95,
        pattern: "patrol",
      }),
    ];

    const fallingIce = [
      new FallingIce({ x: 118, ceilingY: 34, triggerRadius: 80, cooldown: 3.4 }),
      new FallingIce({ x: 478, ceilingY: 34, triggerRadius: 90, cooldown: 3.1 }),
      new FallingIce({ x: 765, ceilingY: 34, triggerRadius: 85, cooldown: 3.5 }),
    ];

    const energyManager = new MagneticEnergyManager({
      initialEnergy: 75,
      pulseCost: 8,
      missCost: 18,
      limited: true,
      crystals: [
        { x: 315, y: 412, value: 28 },
        { x: 478, y: 496, value: 28 },
        { x: 685, y: 412, value: 28 },
        { x: 895, y: 418, value: 28 },
      ],
    });

    return {
      levelNum: 4,
      title: "Polarity Collapse",
      difficulty: "Hard",
      theme: "cave",
      windX: -32,
      stormMode: false,
      playerSpawn: { x: 16, y: 490 },
      solids,
      crevasses,
      bridges: [bridge1, bridge2],
      pinLocks: [pinLock1, pinLock2],
      solenoids: [solenoid1, solenoid2],
      blocks,
      cornices,
      fallingIce,
      energyManager,
      exitGate: { x: 1196, y: 450, w: 54, h: 90 },
    };
  }

  static buildLevel5() {
    const solids = [
      { x: 0, y: 550, w: 340, h: 170, style: "core" },
      { x: 28, y: 468, w: 105, h: 20, style: "ice" },
      { x: 545, y: 550, w: 380, h: 170, style: "core" },
      { x: 555, y: 462, w: 92, h: 20, style: "unstable", unstable: true },
      { x: 818, y: 462, w: 96, h: 20, style: "unstable", unstable: true },
      { x: 1160, y: 550, w: 120, h: 170, style: "core" },
    ].map((p) => this.makePlatform(p));

    const crevasses = [
      { x: 340, y: 550, w: 205, h: 170 },
      { x: 925, y: 550, w: 235, h: 170 },
    ];

    const bridge1 = new Bridge({ x: 336, y: 550, w: 213, h: 22 });
    const pinLock1 = new PinLock({ x: 318, y: 550, label: "TOWER-1" });
    const solenoid1 = new Solenoid({
      id: 1,
      x: 185,
      y: 550,
      requiredPulses: 3,
      pulseSpeed: 1.35,
      goodWidth: 0.25,
      perfectWidth: 0.085,
      slotOffset: 56,
      snapTolerance: 24,
      bridge: bridge1,
      pinLock: pinLock1,
    });

    const pinLock2 = new PinLock({ x: 755, y: 550, label: "TOWER-2" });
    const solenoid2 = new Solenoid({
      id: 2,
      x: 655,
      y: 550,
      requiredPulses: 3,
      pulseSpeed: 1.48,
      goodWidth: 0.23,
      perfectWidth: 0.08,
      slotOffset: 52,
      snapTolerance: 23,
      requiredLeftPolarity: "+",
      requiredRightPolarity: "-",
      bridge: null,
      pinLock: pinLock2,
    });

    const finalBridge = new Bridge({ x: 921, y: 550, w: 243, h: 26, dramaticWave: true });
    const finalPinLock = new PinLock({ x: 905, y: 550, label: "CORE-LOCK" });
    const finalSolenoid = new Solenoid({
      id: 3,
      x: 845,
      y: 550,
      bridge: finalBridge,
      pinLock: finalPinLock,
      requiresSolenoids: [1, 2],
      stages: [
        { requiredPulses: 2, pulseSpeed: 1.32, goodWidth: 0.26, perfectWidth: 0.09 },
        { requiredPulses: 3, pulseSpeed: 1.56, goodWidth: 0.22, perfectWidth: 0.075 },
        { requiredPulses: 3, pulseSpeed: 1.82, goodWidth: 0.18, perfectWidth: 0.06 },
      ],
    });

    const blocks = [
      new MagneticBlock({ id: "B1", x: 56, y: 426, polarity: "+", homeX: 56, homeY: 426, polarityLocked: true }),
      new MagneticBlock({ id: "B2", x: 278, y: 508, polarity: "+", homeX: 278, homeY: 508 }),
      new MagneticBlock({ id: "B3", x: 565, y: 508, polarity: "-", homeX: 565, homeY: 508, polarityLocked: true }),
      new MagneticBlock({ id: "B4", x: 844, y: 420, polarity: "-", homeX: 844, homeY: 420 }),
    ];

    const cornices = [
      new SnowCornice({
        x: 95,
        y: 516,
        w: 52,
        h: 34,
        minX: 82,
        maxX: 325,
        baseSpeed: 152,
        pauseDuration: 0.9,
        pattern: "surge",
      }),
      new SnowCornice({
        x: 375,
        y: 472,
        w: 56,
        h: 32,
        minX: 355,
        maxX: 605,
        baseSpeed: 168,
        pauseDuration: 0.8,
        pattern: "oscillate",
      }),
      new SnowCornice({
        x: 600,
        y: 516,
        w: 56,
        h: 34,
        minX: 558,
        maxX: 908,
        baseSpeed: 182,
        pauseDuration: 0.85,
        pattern: "patrol",
      }),
    ];

    const fallingIce = [
      new FallingIce({ x: 222, ceilingY: 34, triggerRadius: 85, cooldown: 3.1 }),
      new FallingIce({ x: 655, ceilingY: 34, triggerRadius: 85, cooldown: 3.2 }),
      new FallingIce({ x: 1030, ceilingY: 34, triggerRadius: 95, cooldown: 2.9 }),
    ];

    const energyManager = new MagneticEnergyManager({
      initialEnergy: 70,
      pulseCost: 7,
      missCost: 19,
      limited: true,
      crystals: [
        { x: 92, y: 430, value: 26 },
        { x: 432, y: 506, value: 26 },
        { x: 590, y: 424, value: 26 },
        { x: 856, y: 424, value: 26 },
        { x: 1035, y: 506, value: 26 },
      ],
    });

    return {
      levelNum: 5,
      title: "The Final Magnetic Bridge",
      difficulty: "Very Hard",
      theme: "core",
      windX: -72,
      stormMode: true,
      playerSpawn: { x: 14, y: 500 },
      solids,
      crevasses,
      bridges: [bridge1, finalBridge],
      pinLocks: [pinLock1, pinLock2, finalPinLock],
      solenoids: [solenoid1, solenoid2, finalSolenoid],
      blocks,
      cornices,
      fallingIce,
      energyManager,
      exitGate: { x: 1192, y: 460, w: 54, h: 90 },
    };
  }
}

/* ============================================================================
 * 13. HUD MANAGER & PERSISTENCE
 * ============================================================================ */
class HUDManager {
  constructor() {
    this.screens = {
      [GAME_STATES.MAIN_MENU]: document.getElementById("screen-main-menu"),
      [GAME_STATES.HOW_TO_PLAY]: document.getElementById("screen-how-to-play"),
      [GAME_STATES.LEVEL_SELECT]: document.getElementById("screen-level-select"),
      [GAME_STATES.SOUND_SETTINGS]: document.getElementById("screen-sound-settings"),
      [GAME_STATES.PAUSED]: document.getElementById("screen-paused"),
      [GAME_STATES.LEVEL_COMPLETE]: document.getElementById("screen-level-complete"),
      [GAME_STATES.FINAL_VICTORY]: document.getElementById("screen-final-victory"),
      [GAME_STATES.GAME_OVER]: document.getElementById("screen-game-over"),
    };

    this.hud = document.getElementById("hud");
    this.hudLevelBadge = document.getElementById("hud-level-badge");
    this.hudLevelName = document.getElementById("hud-level-name");
    this.hudObjective = document.getElementById("hud-objective");
    this.hudHealthFill = document.getElementById("hud-health-fill");
    this.hudHealthText = document.getElementById("hud-health-text");
    this.hudEnergyFill = document.getElementById("hud-energy-fill");
    this.hudEnergyText = document.getElementById("hud-energy-text");
    this.hudPulseLabel = document.getElementById("hud-pulse-label");
    this.hudPulsePips = document.getElementById("hud-pulse-pips");
    this.hudBridgeFill = document.getElementById("hud-bridge-fill");
    this.hudBridgeText = document.getElementById("hud-bridge-text");

    this.rhythmWrap = document.getElementById("rhythm-bar-wrap");
    this.rhythmLabel = document.getElementById("rhythm-label");
    this.rhythmGood = document.getElementById("rhythm-good-zone");
    this.rhythmPerfect = document.getElementById("rhythm-perfect-zone");
    this.rhythmCursor = document.getElementById("rhythm-cursor");
    this.rhythmFeedback = document.getElementById("rhythm-feedback");

    this.hudScore = document.getElementById("hud-score");
    this.hudTimer = document.getElementById("hud-timer");
    this.hudSoundBtn = document.getElementById("hud-sound-btn");
    this.contextBanner = document.getElementById("hud-context-banner");
    this.contextText = document.getElementById("hud-context-text");

    this.hudSelectedChip = document.getElementById("hud-selected-block");
    this.hudSelectedId = document.getElementById("hud-selected-id");
    this.hudSelectedPolarity = document.getElementById("hud-selected-polarity");

    // Menu & progression nodes
    this.menuTotalScore = document.getElementById("menu-total-score");
    this.menuLevelsCleared = document.getElementById("menu-levels-cleared");
    this.btnSoundLabel = document.getElementById("btn-sound-label");
    this.btnPauseSoundLabel = document.getElementById("btn-pause-sound-label");

    // Sound settings nodes
    this.settingMasterLabel = document.getElementById("setting-master-label");
    this.settingAmbientLabel = document.getElementById("setting-ambient-label");
    this.settingVolumeSlider = document.getElementById("setting-volume-slider");
    this.settingVolumeVal = document.getElementById("setting-volume-val");

    // Level complete nodes
    this.victoryLevelName = document.getElementById("victory-level-name");
    this.resRankBadge = document.getElementById("res-rank-badge");
    this.resRankLabel = document.getElementById("res-rank-label");
    this.resTime = document.getElementById("res-time");
    this.resScore = document.getElementById("res-score");
    this.resPulses = document.getElementById("res-pulses");
    this.resMistakes = document.getElementById("res-mistakes");
    this.btnNextLevel = document.getElementById("btn-next-level");

    // Final victory nodes
    this.finalRankBadge = document.getElementById("final-rank-badge");
    this.finalRankLabel = document.getElementById("final-rank-label");
    this.finalTotalScore = document.getElementById("final-total-score");
    this.finalTotalTime = document.getElementById("final-total-time");
    this.finalPerfectPulses = document.getElementById("final-perfect-pulses");
    this.finalLocks = document.getElementById("final-locks");

    this.gameoverReason = document.getElementById("gameover-reason");
    this.feedbackTimer = 0;
  }

  loadSave() {
    const defaults = {
      currentLevel: 1,
      unlockedLevel: 1,
      completedLevels: [],
      bestScores: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      bestTimes: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      totalScore: 0,
      soundEnabled: true,
      ambientEnabled: true,
      volume: 0.65,
    };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      const completed = Array.isArray(parsed.completedLevels) ? parsed.completedLevels : [];
      const bestScores = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      const bestTimes = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      for (let i = 1; i <= 5; i++) {
        bestScores[i] = parsed.bestScores?.[i] || 0;
        bestTimes[i] = parsed.bestTimes?.[i] || 0;
      }
      return {
        currentLevel: parsed.currentLevel || 1,
        unlockedLevel: Math.max(1, Math.min(5, parsed.unlockedLevel || 1)),
        completedLevels: completed,
        bestScores,
        bestTimes,
        totalScore: Object.values(bestScores).reduce((a, b) => a + b, 0),
        soundEnabled: parsed.soundEnabled !== undefined ? Boolean(parsed.soundEnabled) : true,
        ambientEnabled: parsed.ambientEnabled !== undefined ? Boolean(parsed.ambientEnabled) : true,
        volume: typeof parsed.volume === "number" ? parsed.volume : 0.65,
      };
    } catch {
      return defaults;
    }
  }

  saveData(save) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
    } catch {
      // Ignore storage errors
    }
  }

  showScreen(state) {
    Object.values(this.screens).forEach((el) => {
      if (el) el.classList.remove("active");
    });

    if (this.screens[state]) {
      this.screens[state].classList.add("active");
    }

    const inGameplay =
      state === GAME_STATES.LEVEL_1 ||
      state === GAME_STATES.LEVEL_2 ||
      state === GAME_STATES.LEVEL_3 ||
      state === GAME_STATES.LEVEL_4 ||
      state === GAME_STATES.LEVEL_5 ||
      state === GAME_STATES.PAUSED;

    this.hud.classList.toggle("hidden", !inGameplay);
    this.hud.setAttribute("aria-hidden", String(!inGameplay));
  }

  updateSaveUI(save) {
    const cleared = save.completedLevels.length;
    this.menuTotalScore.textContent = String(save.totalScore);
    this.menuLevelsCleared.textContent = `${cleared} / 5`;

    for (let lvl = 1; lvl <= 5; lvl++) {
      const card = document.getElementById(`card-level-${lvl}`);
      const statusEl = document.getElementById(`lvl${lvl}-status`);
      const bestEl = document.getElementById(`lvl${lvl}-best`);
      const btn = document.getElementById(`btn-play-level-${lvl}`);
      const btnText = document.getElementById(`btn-play-level-${lvl}-text`);

      const unlocked = lvl <= save.unlockedLevel;
      const done = save.completedLevels.includes(lvl);

      card.classList.toggle("locked", !unlocked);
      card.classList.toggle("completed", done);

      if (done) {
        statusEl.textContent = "✓ Completed";
        btn.disabled = false;
        btnText.textContent = "REPLAY";
      } else if (unlocked) {
        statusEl.textContent = "🔓 Unlocked";
        btn.disabled = false;
        btnText.textContent = "LAUNCH";
      } else {
        statusEl.textContent = "🔒 Locked";
        btn.disabled = true;
        btnText.textContent = `LOCKED (CLEAR ${lvl - 1})`;
      }
      bestEl.textContent = String(save.bestScores[lvl] || 0);
    }

    const soundTxt = `SOUND: ${save.soundEnabled ? "ON" : "OFF"}`;
    this.btnSoundLabel.textContent = `SOUND SETTINGS (${save.soundEnabled ? "ON" : "OFF"})`;
    this.btnPauseSoundLabel.textContent = soundTxt;
    this.hudSoundBtn.textContent = save.soundEnabled ? "🔊" : "🔇";

    this.settingMasterLabel.textContent = save.soundEnabled ? "ON" : "OFF";
    this.settingAmbientLabel.textContent = save.ambientEnabled ? "ON" : "OFF";
    const pct = Math.round(save.volume * 100);
    this.settingVolumeSlider.value = String(pct);
    this.settingVolumeVal.textContent = `${pct}%`;
  }

  setRhythmFeedback(text, ratingClass = "") {
    this.rhythmFeedback.textContent = text;
    this.rhythmFeedback.className = `rhythm-feedback ${ratingClass}`.trim();
    this.feedbackTimer = 1.1;
  }

  updateHUD(game, dt) {
    if (this.feedbackTimer > 0) {
      this.feedbackTimer -= dt;
      if (this.feedbackTimer <= 0) {
        this.rhythmFeedback.textContent = "";
        this.rhythmFeedback.className = "rhythm-feedback";
      }
    }

    const lvl = game.levelData;
    if (!lvl) return;

    this.hudLevelBadge.textContent = `LEVEL ${lvl.levelNum}`;
    this.hudLevelName.textContent = lvl.title;

    const hp = Math.round(game.player.health);
    this.hudHealthFill.style.width = `${hp}%`;
    this.hudHealthFill.classList.toggle("low", hp <= 30);
    this.hudHealthText.textContent = String(hp);

    const energy = Math.round(game.energyManager.energy);
    this.hudEnergyFill.style.width = `${energy}%`;
    this.hudEnergyText.textContent = `${energy}%`;

    this.hudScore.textContent = String(game.score);
    this.hudTimer.textContent = formatTime(game.elapsedTime);

    // Bridge activation progress
    const totalBridges = lvl.bridges.length;
    const bridgeSum = lvl.bridges.reduce((acc, b) => acc + (b.active ? b.progress : 0), 0);
    const bridgePct = totalBridges > 0 ? Math.round((bridgeSum / totalBridges) * 100) : 0;
    this.hudBridgeFill.style.width = `${bridgePct}%`;
    this.hudBridgeText.textContent = `${bridgePct}%`;

    // Selected block HUD readout
    if (game.selectedBlock) {
      const b = game.selectedBlock;
      const isPos = b.polarity === "+";
      this.hudSelectedChip.className = `selected-chip ${isPos ? "pos" : "neg"}`;
      this.hudSelectedId.textContent = b.id;
      this.hudSelectedPolarity.textContent = `${isPos ? "+ POSITIVE" : "− NEGATIVE"}${b.polarityLocked ? " 🔒" : ""}`;
    }

    // Active Solenoid for Pulse Pips & Rhythm Bar
    const activeSolenoid =
      lvl.solenoids.find((s) => s.charging) ||
      lvl.solenoids.find((s) => !s.locked) ||
      lvl.solenoids[lvl.solenoids.length - 1];

    if (activeSolenoid) {
      if (activeSolenoid.stages) {
        this.hudPulseLabel.textContent = `STAGE ${activeSolenoid.currentStage + 1}/${activeSolenoid.stages.length}`;
      } else {
        this.hudPulseLabel.textContent = "PULSE LOCK";
      }

      if (this.hudPulsePips.children.length !== activeSolenoid.requiredPulses) {
        this.hudPulsePips.innerHTML = "";
        for (let i = 0; i < activeSolenoid.requiredPulses; i++) {
          const span = document.createElement("span");
          span.className = "pip";
          this.hudPulsePips.appendChild(span);
        }
      }
      Array.from(this.hudPulsePips.children).forEach((pip, idx) => {
        pip.classList.toggle("filled", idx < activeSolenoid.pulsesCompleted);
      });

      const showRhythm = activeSolenoid.charging && !activeSolenoid.locked;
      this.rhythmWrap.classList.toggle("hidden", !showRhythm);
      if (showRhythm) {
        this.rhythmLabel.textContent = activeSolenoid.stages
          ? `CORE STAGE ${activeSolenoid.currentStage + 1}/${activeSolenoid.stages.length}`
          : "SOLENOID PULSE TIMING";
        const goodW = activeSolenoid.goodWidth * 100;
        const perfW = activeSolenoid.perfectWidth * 100;
        this.rhythmGood.style.left = `${50 - goodW / 2}%`;
        this.rhythmGood.style.width = `${goodW}%`;
        this.rhythmPerfect.style.left = `${50 - perfW / 2}%`;
        this.rhythmPerfect.style.width = `${perfW}%`;
        this.rhythmCursor.style.left = `${activeSolenoid.cursor * 100}%`;
      }
    }

    const { objective, banner } = game.computeContextualGuidance();
    this.hudObjective.textContent = objective;
    if (banner) {
      this.contextBanner.classList.remove("hidden");
      this.contextText.textContent = banner;
    } else {
      this.contextBanner.classList.add("hidden");
    }
  }

  static computeRank(score, perfectPulses, totalPulses, mistakes, health) {
    const perfectRatio = totalPulses > 0 ? perfectPulses / totalPulses : 0;
    if (mistakes === 0 && health >= 75 && perfectRatio >= 0.45 && score >= 600) {
      return { rank: "S", cls: "rank-s", desc: "Excellent performance" };
    }
    if (mistakes <= 2 && health >= 50 && score >= 450) {
      return { rank: "A", cls: "rank-a", desc: "Great performance" };
    }
    if (mistakes <= 5 && score >= 250) {
      return { rank: "B", cls: "rank-b", desc: "Successful completion" };
    }
    return { rank: "C", cls: "rank-c", desc: "Completed with mistakes" };
  }

  showLevelComplete(game) {
    this.victoryLevelName.textContent = `Level ${game.currentLevelNum} – ${game.levelData.title}`;
    this.resTime.textContent = formatTime(game.elapsedTime);
    this.resScore.textContent = String(game.score);
    this.resPulses.textContent = `${game.perfectPulses} / ${game.successfulPulses}`;
    this.resMistakes.textContent = String(game.mistakes);

    const rating = HUDManager.computeRank(
      game.score,
      game.perfectPulses,
      game.successfulPulses,
      game.mistakes,
      game.player.health
    );
    this.resRankBadge.textContent = `${rating.rank} RANK`;
    this.resRankBadge.className = `rank-badge ${rating.cls}`;
    this.resRankLabel.textContent = rating.desc;

    this.btnNextLevel.classList.toggle("hidden", game.currentLevelNum >= 5);
    this.showScreen(GAME_STATES.LEVEL_COMPLETE);
  }

  showFinalVictory(game) {
    const totalScore = Object.values(game.save.bestScores).reduce((a, b) => a + b, 0);
    const totalTime = Object.values(game.save.bestTimes).reduce((a, b) => a + b, 0);
    this.finalTotalScore.textContent = String(totalScore);
    this.finalTotalTime.textContent = formatTime(totalTime || game.elapsedTime);
    this.finalPerfectPulses.textContent = String(game.perfectPulses);
    this.finalLocks.textContent = String(game.successfulLocks);

    const rating = HUDManager.computeRank(
      game.score,
      game.perfectPulses,
      game.successfulPulses,
      game.mistakes,
      game.player.health
    );
    this.finalRankBadge.textContent = `${rating.rank} RANK`;
    this.finalRankBadge.className = `rank-badge ${rating.cls}`;
    this.finalRankLabel.textContent = rating.desc;

    this.showScreen(GAME_STATES.FINAL_VICTORY);
  }

  showGameOver(reason) {
    this.gameoverReason.textContent = reason;
    this.showScreen(GAME_STATES.GAME_OVER);
  }
}

/* ============================================================================
 * 14. MAIN GAME CONTROLLER
 * ============================================================================ */
class Game {
  constructor() {
    this.canvas = document.getElementById("game-canvas");
    this.ctx = this.canvas.getContext("2d");

    this.audio = new AudioManager();
    this.particles = new ParticleSystem();
    this.ui = new HUDManager();

    this.save = this.ui.loadSave();
    this.audio.setEnabled(this.save.soundEnabled);
    this.audio.setAmbientEnabled(this.save.ambientEnabled);
    this.audio.setVolume(this.save.volume);
    this.ui.updateSaveUI(this.save);

    this.state = GAME_STATES.MAIN_MENU;
    this.previousPlayState = GAME_STATES.LEVEL_1;
    this.soundReturnState = GAME_STATES.MAIN_MENU;
    this.currentLevelNum = 1;

    this.levelData = null;
    this.player = null;
    this.energyManager = null;
    this.selectedBlock = null;

    this.score = 0;
    this.elapsedTime = 0;
    this.successfulPulses = 0;
    this.perfectPulses = 0;
    this.successfulLocks = 0;
    this.mistakes = 0;
    this.transientMessage = "";
    this.transientTimer = 0;
    this.auroraPhase = 0;

    this.input = {
      left: false,
      right: false,
      jumpPressed: false,
    };

    this.lastTimestamp = performance.now();
    this.bindEvents();
    this.ui.showScreen(GAME_STATES.MAIN_MENU);
    requestAnimationFrame((t) => this.loop(t));
  }

  bindEvents() {
    document.getElementById("btn-start-game").addEventListener("click", () => {
      this.audio.playClick();
      const targetLevel = Math.min(5, this.save.unlockedLevel || 1);
      this.startLevel(targetLevel);
    });

    document.getElementById("btn-level-select").addEventListener("click", () => {
      this.audio.playClick();
      this.ui.updateSaveUI(this.save);
      this.setState(GAME_STATES.LEVEL_SELECT);
    });

    document.getElementById("btn-how-to-play").addEventListener("click", () => {
      this.audio.playClick();
      this.setState(GAME_STATES.HOW_TO_PLAY);
    });

    document.getElementById("btn-sound-settings").addEventListener("click", () => {
      this.audio.playClick();
      this.soundReturnState = GAME_STATES.MAIN_MENU;
      this.ui.updateSaveUI(this.save);
      this.setState(GAME_STATES.SOUND_SETTINGS);
    });

    document.getElementById("btn-htp-back").addEventListener("click", () => {
      this.audio.playClick();
      this.setState(GAME_STATES.MAIN_MENU);
    });

    document.getElementById("btn-lvl-back").addEventListener("click", () => {
      this.audio.playClick();
      this.setState(GAME_STATES.MAIN_MENU);
    });

    // Sound Settings controls
    document.getElementById("btn-setting-master").addEventListener("click", () => {
      this.toggleSound();
      this.audio.playClick();
    });

    document.getElementById("btn-setting-ambient").addEventListener("click", () => {
      this.save.ambientEnabled = !this.save.ambientEnabled;
      this.audio.setAmbientEnabled(this.save.ambientEnabled);
      this.ui.saveData(this.save);
      this.ui.updateSaveUI(this.save);
      this.audio.playClick();
    });

    document.getElementById("setting-volume-slider").addEventListener("input", (e) => {
      const val = Number(e.target.value) / 100;
      this.save.volume = val;
      this.audio.setVolume(val);
      this.ui.saveData(this.save);
      this.ui.updateSaveUI(this.save);
    });

    document.getElementById("btn-test-sound").addEventListener("click", () => {
      this.audio.init();
      this.audio.playPulse("PERFECT");
    });

    document.getElementById("btn-sound-back").addEventListener("click", () => {
      this.audio.playClick();
      this.setState(this.soundReturnState);
    });

    // 5 Level Select Buttons
    for (let lvl = 1; lvl <= 5; lvl++) {
      document.getElementById(`btn-play-level-${lvl}`).addEventListener("click", () => {
        if (lvl > this.save.unlockedLevel) return;
        this.audio.playClick();
        this.startLevel(lvl);
      });
    }

    // HUD buttons
    document.getElementById("hud-sound-btn").addEventListener("click", () => {
      this.toggleSound();
      this.audio.playClick();
    });

    document.getElementById("hud-pause-btn").addEventListener("click", () => {
      this.audio.playClick();
      this.togglePause();
    });

    document.getElementById("hud-restart-btn").addEventListener("click", () => {
      this.audio.playClick();
      this.startLevel(this.currentLevelNum);
    });

    // Pause buttons
    document.getElementById("btn-resume").addEventListener("click", () => {
      this.audio.playClick();
      this.togglePause();
    });

    document.getElementById("btn-pause-restart").addEventListener("click", () => {
      this.audio.playClick();
      this.startLevel(this.currentLevelNum);
    });

    document.getElementById("btn-pause-sound").addEventListener("click", () => {
      this.toggleSound();
      this.audio.playClick();
    });

    document.getElementById("btn-pause-menu").addEventListener("click", () => {
      this.audio.playClick();
      this.setState(GAME_STATES.MAIN_MENU);
    });

    // Level Complete buttons
    document.getElementById("btn-next-level").addEventListener("click", () => {
      this.audio.playClick();
      if (this.currentLevelNum < 5) {
        this.startLevel(this.currentLevelNum + 1);
      }
    });

    document.getElementById("btn-victory-replay").addEventListener("click", () => {
      this.audio.playClick();
      this.startLevel(this.currentLevelNum);
    });

    document.getElementById("btn-victory-menu").addEventListener("click", () => {
      this.audio.playClick();
      this.setState(GAME_STATES.MAIN_MENU);
    });

    // Final Victory buttons
    document.getElementById("btn-final-level-select").addEventListener("click", () => {
      this.audio.playClick();
      this.ui.updateSaveUI(this.save);
      this.setState(GAME_STATES.LEVEL_SELECT);
    });

    document.getElementById("btn-final-replay").addEventListener("click", () => {
      this.audio.playClick();
      this.startLevel(5);
    });

    document.getElementById("btn-final-menu").addEventListener("click", () => {
      this.audio.playClick();
      this.setState(GAME_STATES.MAIN_MENU);
    });

    // Game Over buttons
    document.getElementById("btn-gameover-restart").addEventListener("click", () => {
      this.audio.playClick();
      this.startLevel(this.currentLevelNum);
    });

    document.getElementById("btn-gameover-menu").addEventListener("click", () => {
      this.audio.playClick();
      this.setState(GAME_STATES.MAIN_MENU);
    });

    window.addEventListener("keydown", (e) => this.handleKeyDown(e));
    window.addEventListener("keyup", (e) => this.handleKeyUp(e));
    this.canvas.addEventListener("mousedown", (e) => this.handleCanvasClick(e));
  }

  toggleSound() {
    this.save.soundEnabled = !this.save.soundEnabled;
    this.audio.setEnabled(this.save.soundEnabled);
    this.ui.saveData(this.save);
    this.ui.updateSaveUI(this.save);
  }

  setState(newState) {
    this.state = newState;
    this.ui.showScreen(newState);
  }

  getStateForLevel(levelNum) {
    return GAME_STATES[`LEVEL_${levelNum}`] || GAME_STATES.LEVEL_1;
  }

  startLevel(levelNum) {
    if (document.activeElement && typeof document.activeElement.blur === "function") {
      document.activeElement.blur();
    }
    this.audio.init();
    this.currentLevelNum = levelNum;
    this.save.currentLevel = levelNum;
    this.ui.saveData(this.save);

    this.levelData = LevelManager.buildLevel(levelNum);
    this.player = new Player(this.levelData.playerSpawn.x, this.levelData.playerSpawn.y);
    this.energyManager = this.levelData.energyManager;
    this.selectedBlock = this.levelData.blocks[0] || null;
    if (this.selectedBlock) this.selectedBlock.selected = true;

    this.particles.clearDynamic();
    this.score = 0;
    this.elapsedTime = 0;
    this.successfulPulses = 0;
    this.perfectPulses = 0;
    this.successfulLocks = 0;
    this.mistakes = 0;
    this.transientMessage = levelNum === 1 ? "Welcome to the Glacier Solenoid Facility!" : "";
    this.transientTimer = levelNum === 1 ? 3.2 : 0;
    this.input.left = false;
    this.input.right = false;
    this.input.jumpPressed = false;
    this.ui.setRhythmFeedback("");

    const playState = this.getStateForLevel(levelNum);
    this.previousPlayState = playState;
    this.setState(playState);
    this.ui.updateHUD(this, 0);
  }

  togglePause() {
    if (this.isPlaying()) {
      this.previousPlayState = this.state;
      this.input.left = false;
      this.input.right = false;
      this.setState(GAME_STATES.PAUSED);
    } else if (this.state === GAME_STATES.PAUSED) {
      this.setState(this.previousPlayState);
    }
  }

  isPlaying() {
    return (
      this.state === GAME_STATES.LEVEL_1 ||
      this.state === GAME_STATES.LEVEL_2 ||
      this.state === GAME_STATES.LEVEL_3 ||
      this.state === GAME_STATES.LEVEL_4 ||
      this.state === GAME_STATES.LEVEL_5
    );
  }

  handleKeyDown(e) {
    const code = e.code;

    if (
      code === "Space" ||
      code === "ArrowLeft" ||
      code === "ArrowRight" ||
      code === "ArrowUp" ||
      code === "ArrowDown"
    ) {
      if (this.isPlaying()) e.preventDefault();
    }

    if (code === "Escape") {
      if (this.isPlaying() || this.state === GAME_STATES.PAUSED) {
        this.togglePause();
      }
      return;
    }

    if (!this.isPlaying()) return;

    if (code === "KeyA" || code === "ArrowLeft") this.input.left = true;
    if (code === "KeyD" || code === "ArrowRight") this.input.right = true;

    if (e.repeat) return;

    if (code === "Space") {
      this.input.jumpPressed = true;
    } else if (code === "KeyR") {
      this.audio.playClick();
      this.startLevel(this.currentLevelNum);
    } else if (code === "KeyQ") {
      this.handleFlipPolarity();
    } else if (code === "KeyE") {
      this.handleSolenoidInteract();
    } else if (code === "KeyX") {
      this.handlePulseTrigger();
    }
  }

  handleKeyUp(e) {
    const code = e.code;
    if (code === "KeyA" || code === "ArrowLeft") this.input.left = false;
    if (code === "KeyD" || code === "ArrowRight") this.input.right = false;
  }

  handleCanvasClick(e) {
    this.audio.init();
    if (!this.isPlaying() || !this.levelData) return;

    const rect = this.canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * CANVAS_W;
    const my = ((e.clientY - rect.top) / rect.height) * CANVAS_H;

    for (const block of this.levelData.blocks) {
      if (CollisionManager.pointInRect(mx, my, block, 10)) {
        this.selectBlock(block);
        this.audio.playSelect();
        const lockTxt = block.polarityLocked ? " [LOCKED]" : " — Press [Q] to switch polarity!";
        this.showTransient(`Selected ${block.id} (${block.polarity})${lockTxt}`, 2.2);
        return;
      }
    }
  }

  selectBlock(block) {
    for (const b of this.levelData.blocks) {
      b.selected = b === block;
    }
    this.selectedBlock = block;
  }

  handleFlipPolarity() {
    if (!this.levelData || !this.player) return;

    const pcx = this.player.x + this.player.w / 2;
    const pcy = this.player.y + this.player.h / 2;

    let nearest = null;
    let nearestDist = Infinity;
    for (const b of this.levelData.blocks) {
      if (b.lockedInSolenoid) continue;
      const d = Math.hypot(b.x + b.w / 2 - pcx, b.y + b.h / 2 - pcy);
      if (d < nearestDist) {
        nearestDist = d;
        nearest = b;
      }
    }

    let target = this.selectedBlock;
    if (
      !target ||
      target.lockedInSolenoid ||
      (nearest &&
        nearestDist <= 78 &&
        Math.hypot(target.x + target.w / 2 - pcx, target.y + target.h / 2 - pcy) > 105)
    ) {
      target = nearest;
    }

    if (target) {
      this.selectBlock(target);
      target.flipPolarity(this.audio, this.particles, this);
    }
  }

  handleSolenoidInteract() {
    if (!this.levelData || !this.player) return;

    const nearby = this.levelData.solenoids.find((s) => !s.locked && s.isPlayerInRange(this.player));
    if (!nearby) {
      this.showTransient("Move closer to a Solenoid mechanism to interact [E].", 2.0);
      return;
    }

    for (const s of this.levelData.solenoids) {
      if (s !== nearby) s.charging = false;
    }

    const res = nearby.tryStartCharging(this.audio, this.particles, this, this.levelData.solenoids);
    if (!res.ok) {
      this.showTransient(res.reason, 2.5);
    } else if (!res.toggledOff) {
      this.showTransient("Press X when the indicator enters the target zone.", 2.4);
    }
  }

  handlePulseTrigger() {
    if (!this.levelData) return;

    const chargingSolenoid = this.levelData.solenoids.find((s) => s.charging && !s.locked);
    if (!chargingSolenoid) {
      this.showTransient("Align opposite blocks & press [E] at a Solenoid before pulsing [X]!", 2.2);
      return;
    }

    const res = chargingSolenoid.triggerPulse(this.audio, this.particles, this);
    if (!res) return;

    if (res.rating === "PERFECT") {
      this.ui.setRhythmFeedback("PERFECT! +100", "perfect");
    } else if (res.rating === "GOOD") {
      this.ui.setRhythmFeedback("GOOD! +60", "good");
    } else {
      this.ui.setRhythmFeedback("MISS! -20", "miss");
    }

    if (this.energyManager.isDepleted()) {
      this.triggerGameOver("Magnetic energy depleted! Collect crystals to sustain pulses.");
    }
  }

  addScore(delta) {
    this.score = Math.max(0, this.score + delta);
  }

  showTransient(msg, duration = 2.0) {
    this.transientMessage = msg;
    this.transientTimer = duration;
  }

  computeContextualGuidance() {
    if (!this.levelData) return { objective: "", banner: "" };

    const activeSolenoid = this.levelData.solenoids.find((s) => !s.locked);
    let objective = "Cross the stabilized bridge and reach the Exit Gate";
    if (activeSolenoid) {
      if (activeSolenoid.stages) {
        objective = `Final Core Stage ${activeSolenoid.currentStage + 1}/3 (${activeSolenoid.pulsesCompleted}/${activeSolenoid.requiredPulses} pulses)`;
      } else {
        objective = `Solenoid ${activeSolenoid.id}: ${activeSolenoid.pulsesCompleted}/${activeSolenoid.requiredPulses} pulses`;
      }
    }

    if (this.transientTimer > 0 && this.transientMessage) {
      return { objective, banner: this.transientMessage };
    }

    if (this.currentLevelNum === 1) {
      const s = this.levelData.solenoids[0];
      if (s.locked) {
        return { objective, banner: "Pin-lock activated! Cross the bridge!" };
      }
      if (s.charging) {
        return {
          objective,
          banner: "Press X when the indicator enters the target zone.",
        };
      }
      if (s.aligned) {
        return { objective, banner: "Blocks aligned! Stand near the solenoid and press [E]." };
      }
      const b1 = this.levelData.blocks[0];
      const b2 = this.levelData.blocks[1];
      if (b1.polarity === b2.polarity) {
        return { objective, banner: "Find the opposite polarity blocks." };
      }
      return { objective, banner: "Align both blocks with the solenoid." };
    }

    if (activeSolenoid) {
      if (activeSolenoid.charging) {
        return {
          objective,
          banner: `Rhythm active! Press [X] in zone (${activeSolenoid.pulsesCompleted}/${activeSolenoid.requiredPulses})`,
        };
      }
      if (activeSolenoid.aligned) {
        return { objective, banner: `Solenoid ${activeSolenoid.id} ready! Press [E] to charge!` };
      }
      if (activeSolenoid.blockFree && !activeSolenoid.isPowered(this.levelData.solenoids)) {
        return { objective, banner: "Activate Towers 1 & 2 first to energize the Central Core!" };
      }
      if (activeSolenoid.isPlayerInRange(this.player)) {
        if (activeSolenoid.requiredLeftPolarity) {
          return {
            objective,
            banner: `Reposition (${activeSolenoid.requiredLeftPolarity}) Left and (${activeSolenoid.requiredRightPolarity}) Right into slots!`,
          };
        }
        return { objective, banner: "Align one (+) and one (−) block in the Solenoid slots!" };
      }
    } else {
      return { objective, banner: "All bridges stabilized! Enter the glowing Exit Gate!" };
    }

    return { objective, banner: "" };
  }

  updateMagneticFieldInteractions(dt) {
    const blocks = this.levelData.blocks;
    for (let i = 0; i < blocks.length; i++) {
      for (let j = i + 1; j < blocks.length; j++) {
        const a = blocks[i];
        const b = blocks[j];
        if (a.lockedInSolenoid || b.lockedInSolenoid) continue;
        if (Math.abs(a.y - b.y) > 26) continue;

        const acx = a.x + a.w / 2;
        const bcx = b.x + b.w / 2;
        const dist = Math.abs(acx - bcx);

        if (dist > 44 && dist < 125) {
          const dir = acx < bcx ? 1 : -1;
          if (a.polarity === b.polarity) {
            if (dist < 82) {
              const force = 55 * dt;
              a.vx -= dir * force;
              b.vx += dir * force;
            }
          } else {
            const force = 32 * dt;
            a.vx += dir * force;
            b.vx -= dir * force;
          }
        }
      }
    }
  }

  updateUnstablePlatforms(dt) {
    for (const p of this.levelData.solids) {
      if (!p.unstable) continue;
      if (p.state === "cracking") {
        p.crackTimer -= dt;
        if (Math.random() < 0.35) {
          this.particles.emitBurst(p.x + Math.random() * p.w, p.y + p.h, {
            count: 1,
            color: "#bae6fd",
            speedMin: 15,
            speedMax: 45,
            sizeMin: 1.5,
            sizeMax: 3,
            lifeMin: 0.25,
            lifeMax: 0.45,
          });
        }
        if (p.crackTimer <= 0) {
          p.state = "collapsed";
          p.respawnTimer = p.respawnDuration;
          this.audio.playIceCrack();
          this.particles.emitBurst(p.x + p.w / 2, p.y + p.h / 2, {
            count: 16,
            color: "#7dd3fc",
            speedMin: 40,
            speedMax: 150,
          });
        }
      } else if (p.state === "collapsed") {
        p.respawnTimer -= dt;
        if (p.respawnTimer <= 0) {
          p.state = "intact";
          p.crackTimer = p.crackDuration;
        }
      }
    }
  }

  updateGameplay(dt) {
    this.elapsedTime += dt;
    if (this.transientTimer > 0) this.transientTimer -= dt;

    this.updateUnstablePlatforms(dt);

    const solids = this.levelData.solids.filter((s) => !s.unstable || s.state !== "collapsed");
    for (const br of this.levelData.bridges) {
      br.update(dt, this.particles);
      if (br.isSolid()) {
        solids.push(br.getSolidRect());
      }
    }

    this.updateMagneticFieldInteractions(dt);
    for (const block of this.levelData.blocks) {
      block.update(dt, solids, this.levelData.blocks, this.particles);
    }

    this.player.update(dt, this.input, solids, this.levelData.blocks, this.audio, this.particles);
    this.input.jumpPressed = false;

    this.energyManager.update(dt, this.player, this.audio, this.particles, this);

    for (const sol of this.levelData.solenoids) {
      sol.update(dt, this.player, this.levelData.blocks, this.particles, this, this.levelData.solenoids);
    }

    for (const cornice of this.levelData.cornices) {
      cornice.update(dt, this.particles, this.audio);
      if (CollisionManager.aabb(this.player, cornice)) {
        const knockDir = this.player.x + this.player.w / 2 < cornice.x + cornice.w / 2 ? -1 : 1;
        if (this.player.takeDamage(25, knockDir, this.audio, this.particles)) {
          this.addScore(-30);
          this.mistakes += 1;
          this.showTransient("Hit by Snow Cornice! -25 HP / -30 pts", 1.8);
          if (this.player.health <= 0) {
            this.triggerGameOver("Overwhelmed by moving snow cornices.");
            return;
          }
        }
      }
    }

    for (const ice of this.levelData.fallingIce) {
      ice.update(dt, this.player, solids, this.particles, this.audio);
      if (ice.canHurtPlayer() && CollisionManager.aabb(this.player, ice)) {
        const knockDir = this.player.x + this.player.w / 2 < ice.x + ice.w / 2 ? -1 : 1;
        if (this.player.takeDamage(25, knockDir, this.audio, this.particles)) {
          this.addScore(-30);
          this.mistakes += 1;
          this.showTransient("Struck by Falling Ice! -25 HP / -30 pts", 1.8);
          if (this.player.health <= 0) {
            this.triggerGameOver("Crushed by falling glacier ice.");
            return;
          }
        }
      }
    }

    if (this.player.y > CANVAS_H - 12) {
      this.triggerGameOver("Fell into a deep glacial crevasse.");
      return;
    }

    const allLocked = this.levelData.solenoids.every((s) => s.locked);
    if (allLocked && CollisionManager.aabb(this.player, this.levelData.exitGate)) {
      this.triggerVictory();
      return;
    }

    this.ui.updateHUD(this, dt);
  }

  triggerVictory() {
    this.addScore(300);
    this.audio.playVictory();
    this.particles.emitBurst(this.levelData.exitGate.x + 27, this.levelData.exitGate.y + 35, {
      count: 48,
      color: "#67e8f9",
      speedMin: 60,
      speedMax: 290,
      lifeMin: 0.7,
      lifeMax: 1.4,
    });

    if (!this.save.completedLevels.includes(this.currentLevelNum)) {
      this.save.completedLevels.push(this.currentLevelNum);
    }
    const prevBest = this.save.bestScores[this.currentLevelNum] || 0;
    if (this.score > prevBest) {
      this.save.bestScores[this.currentLevelNum] = this.score;
    }
    const prevTime = this.save.bestTimes[this.currentLevelNum] || 0;
    if (prevTime === 0 || this.elapsedTime < prevTime) {
      this.save.bestTimes[this.currentLevelNum] = Math.round(this.elapsedTime);
    }
    this.save.totalScore = Object.values(this.save.bestScores).reduce((a, b) => a + b, 0);

    if (this.currentLevelNum < 5 && this.save.unlockedLevel < this.currentLevelNum + 1) {
      this.save.unlockedLevel = this.currentLevelNum + 1;
    }
    if (this.currentLevelNum < 5) {
      this.save.currentLevel = this.currentLevelNum + 1;
    }

    this.ui.saveData(this.save);
    this.ui.updateSaveUI(this.save);

    if (this.currentLevelNum === 5) {
      this.setState(GAME_STATES.FINAL_VICTORY);
      this.ui.showFinalVictory(this);
    } else {
      this.setState(GAME_STATES.LEVEL_COMPLETE);
      this.ui.showLevelComplete(this);
    }
  }

  triggerGameOver(reason) {
    this.audio.playGameOver();
    this.setState(GAME_STATES.GAME_OVER);
    this.ui.showGameOver(reason);
  }

  loop(timestamp) {
    const dt = Math.min(0.04, Math.max(0.001, (timestamp - this.lastTimestamp) / 1000));
    this.lastTimestamp = timestamp;
    this.auroraPhase += dt;

    if (this.state !== GAME_STATES.PAUSED) {
      const windX = this.levelData && this.isPlaying() ? this.levelData.windX : 14;
      const storm = this.levelData && this.isPlaying() ? this.levelData.stormMode : false;
      this.particles.update(dt, windX, storm);
    }

    if (this.isPlaying()) {
      this.updateGameplay(dt);
    }

    this.render(timestamp / 1000);
    requestAnimationFrame((t) => this.loop(t));
  }

  render(time) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    if (
      !this.levelData ||
      this.state === GAME_STATES.MAIN_MENU ||
      this.state === GAME_STATES.HOW_TO_PLAY ||
      this.state === GAME_STATES.LEVEL_SELECT ||
      this.state === GAME_STATES.SOUND_SETTINGS
    ) {
      this.renderMenuBackdrop(ctx, time);
      this.particles.renderSnow(ctx);
      return;
    }

    this.renderLevelBackground(ctx, time);
    this.renderCrevasses(ctx, time);
    this.renderPlatforms(ctx, time);

    for (const br of this.levelData.bridges) br.render(ctx, time);
    for (const pl of this.levelData.pinLocks) pl.render(ctx);

    this.renderExitGate(ctx, time);

    for (const sol of this.levelData.solenoids) {
      sol.render(ctx, time, this.player, this.levelData.solenoids);
    }

    this.renderMagneticFieldArcs(ctx, time);
    this.energyManager.render(ctx, time);

    for (const block of this.levelData.blocks) block.render(ctx, time);
    for (const cornice of this.levelData.cornices) cornice.render(ctx, time);
    for (const ice of this.levelData.fallingIce) ice.render(ctx, time);

    this.player.render(ctx, time);

    this.particles.renderSnow(ctx);
    this.particles.renderDynamic(ctx);
  }

  renderMenuBackdrop(ctx, time) {
    const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    sky.addColorStop(0, "#020b1a");
    sky.addColorStop(0.55, "#08203e");
    sky.addColorStop(1, "#0d3258");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    this.renderAurora(ctx, time, 0.34);

    drawMountainLayer(ctx, CANVAS_H - 210, 120, "#0b2747", 0.9, [0, 170, 340, 560, 760, 960, 1140, 1280]);
    drawMountainLayer(ctx, CANVAS_H - 120, 95, "#10355c", 1, [0, 140, 290, 480, 680, 880, 1070, 1280]);

    ctx.fillStyle = "#081c34";
    ctx.fillRect(0, CANVAS_H - 70, CANVAS_W, 70);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(0, CANVAS_H - 70, CANVAS_W, 3);
  }

  renderLevelBackground(ctx, time) {
    const theme = this.levelData.theme;
    const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_H);

    if (theme === "lab") {
      sky.addColorStop(0, "#04162d");
      sky.addColorStop(0.55, "#0b3259");
      sky.addColorStop(1, "#134575");
    } else if (theme === "glacier") {
      sky.addColorStop(0, "#031024");
      sky.addColorStop(0.55, "#09274a");
      sky.addColorStop(1, "#103b66");
    } else if (theme === "shearing") {
      sky.addColorStop(0, "#040819");
      sky.addColorStop(0.5, "#0d1a3d");
      sky.addColorStop(1, "#122952");
    } else if (theme === "cave") {
      sky.addColorStop(0, "#020512");
      sky.addColorStop(0.5, "#08112e");
      sky.addColorStop(1, "#0d1d42");
    } else {
      // core (Level 5)
      sky.addColorStop(0, "#050418");
      sky.addColorStop(0.45, "#14103a");
      sky.addColorStop(1, "#0b2144");
    }

    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    this.renderAurora(ctx, time, theme === "core" ? 0.45 : theme === "shearing" ? 0.34 : 0.24);

    if (theme === "lab") {
      ctx.fillStyle = "rgba(14, 46, 82, 0.58)";
      for (let x = 90; x < CANVAS_W; x += 260) {
        ctx.fillRect(x, 60, 44, CANVAS_H - 60);
        ctx.strokeStyle = "rgba(103, 232, 249, 0.22)";
        ctx.lineWidth = 2;
        ctx.strokeRect(x, 60, 44, CANVAS_H - 60);
      }
      drawMountainLayer(ctx, 480, 100, "#0d2e52", 0.85, [0, 180, 370, 590, 820, 1040, 1280]);
    } else if (theme === "glacier") {
      drawMountainLayer(ctx, 450, 155, "#0b294d", 0.9, [0, 140, 310, 490, 680, 880, 1080, 1280]);
      drawMountainLayer(ctx, 505, 105, "#123861", 1, [0, 200, 420, 640, 860, 1090, 1280]);
      // Atmospheric drifting fog band
      const fogShift = Math.sin(time * 0.45) * 40;
      const fog = ctx.createLinearGradient(0, 440, 0, 550);
      fog.addColorStop(0, "rgba(186, 230, 253, 0)");
      fog.addColorStop(0.5, "rgba(186, 230, 253, 0.09)");
      fog.addColorStop(1, "rgba(186, 230, 253, 0)");
      ctx.fillStyle = fog;
      ctx.fillRect(fogShift - 40, 440, CANVAS_W + 80, 110);
    } else if (theme === "shearing") {
      drawMountainLayer(ctx, 430, 175, "#0a1633", 0.94, [0, 130, 290, 470, 660, 850, 1050, 1280]);
      drawMountainLayer(ctx, 490, 120, "#102347", 1, [0, 210, 410, 610, 810, 1030, 1280]);
    } else if (theme === "cave") {
      // Dark navy ice cavern roof & stalactites
      ctx.fillStyle = "#040b1d";
      ctx.fillRect(0, 0, CANVAS_W, 38);
      for (let sx = 40; sx < CANVAS_W; sx += 95) {
        ctx.beginPath();
        ctx.moveTo(sx, 38);
        ctx.lineTo(sx + 16, 78 + (sx % 30));
        ctx.lineTo(sx + 32, 38);
        ctx.closePath();
        ctx.fill();
      }
      // Electrical cave conduits
      ctx.strokeStyle = "rgba(168, 85, 247, 0.25)";
      ctx.lineWidth = 2;
      for (let y = 130; y < 380; y += 110) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(CANVAS_W, y + Math.sin(time + y) * 6);
        ctx.stroke();
      }
    } else {
      // Level 5 mountain core
      ctx.fillStyle = "#07091e";
      ctx.fillRect(0, 0, CANVAS_W, 38);
      drawMountainLayer(ctx, 440, 195, "#0e1336", 0.92, [0, 140, 320, 520, 720, 940, 1120, 1280]);
      // Giant glowing background solenoid spire silhouettes
      for (const tx of [185, 655, 845]) {
        ctx.fillStyle = "rgba(30, 41, 82, 0.5)";
        ctx.fillRect(tx - 24, 100, 48, 450);
        ctx.strokeStyle = "rgba(192, 132, 252, 0.26)";
        ctx.lineWidth = 2;
        ctx.strokeRect(tx - 24, 100, 48, 450);
      }
    }

    const crystalSpots =
      theme === "lab"
        ? [140, 320, 580, 1080]
        : theme === "glacier"
        ? [55, 240, 460, 780, 1130]
        : theme === "shearing"
        ? [65, 290, 740, 910, 1210]
        : [75, 295, 620, 880, 1200];

    const crystalColor = theme === "cave" || theme === "core" ? "#a855f7" : "#38bdf8";
    const baseGround = theme === "lab" ? 520 : theme === "core" ? 550 : 540;
    for (const cx of crystalSpots) {
      drawIceCrystalCluster(ctx, cx, baseGround, crystalColor);
    }
  }

  renderAurora(ctx, time, intensity) {
    ctx.save();
    for (let layer = 0; layer < 2; layer++) {
      const grad = ctx.createLinearGradient(0, 40, CANVAS_W, 240);
      grad.addColorStop(0, "rgba(56, 189, 248, 0)");
      grad.addColorStop(0.35, `rgba(56, 189, 248, ${intensity})`);
      grad.addColorStop(0.65, `rgba(168, 85, 247, ${intensity * 0.9})`);
      grad.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = grad;

      ctx.beginPath();
      ctx.moveTo(0, 190 + layer * 30);
      for (let x = 0; x <= CANVAS_W; x += 80) {
        const y = 110 + layer * 35 + Math.sin(x * 0.005 + time * (0.6 + layer * 0.2)) * 28;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(CANVAS_W, 250);
      ctx.lineTo(0, 250);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  renderCrevasses(ctx, time) {
    for (const c of this.levelData.crevasses) {
      const abyssGrad = ctx.createLinearGradient(c.x, c.y, c.x, CANVAS_H);
      abyssGrad.addColorStop(0, "#041328");
      abyssGrad.addColorStop(0.6, "#020814");
      abyssGrad.addColorStop(1, "#00040a");
      ctx.fillStyle = abyssGrad;
      ctx.fillRect(c.x, c.y, c.w, c.h);

      ctx.fillStyle = "#0b2a4a";
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(c.x + 16, c.y + 55);
      ctx.lineTo(c.x + 7, c.y + 120);
      ctx.lineTo(c.x + 20, CANVAS_H);
      ctx.lineTo(c.x, CANVAS_H);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(c.x + c.w, c.y);
      ctx.lineTo(c.x + c.w - 16, c.y + 60);
      ctx.lineTo(c.x + c.w - 6, c.y + 130);
      ctx.lineTo(c.x + c.w - 18, CANVAS_H);
      ctx.lineTo(c.x + c.w, CANVAS_H);
      ctx.closePath();
      ctx.fill();

      const mistAlpha = 0.14 + 0.06 * Math.sin(time * 2);
      const mist = ctx.createLinearGradient(c.x, CANVAS_H - 70, c.x, CANVAS_H);
      mist.addColorStop(0, "rgba(56, 189, 248, 0)");
      mist.addColorStop(1, `rgba(56, 189, 248, ${mistAlpha})`);
      ctx.fillStyle = mist;
      ctx.fillRect(c.x, CANVAS_H - 70, c.w, 70);
    }
  }

  renderPlatforms(ctx, time) {
    for (const p of this.levelData.solids) {
      if (p.unstable && p.state === "collapsed") {
        ctx.save();
        ctx.strokeStyle = "rgba(103, 232, 249, 0.25)";
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(p.x, p.y, p.w, p.h);
        ctx.restore();
        continue;
      }

      const shakeX = p.unstable && p.state === "cracking" ? Math.sin(time * 48) * 2.5 : 0;
      const px = p.x + shakeX;

      const rockGrad = ctx.createLinearGradient(px, p.y, px, p.y + p.h);
      if (p.style === "lab") {
        rockGrad.addColorStop(0, "#13355c");
        rockGrad.addColorStop(1, "#07182e");
      } else if (p.style === "ice" || p.style === "unstable") {
        rockGrad.addColorStop(0, "#1d4f7a");
        rockGrad.addColorStop(1, "#0c2b4a");
      } else if (p.style === "cave" || p.style === "core") {
        rockGrad.addColorStop(0, "#172554");
        rockGrad.addColorStop(1, "#050b1f");
      } else {
        rockGrad.addColorStop(0, "#142f57");
        rockGrad.addColorStop(1, "#061124");
      }

      ctx.fillStyle = rockGrad;
      ctx.fillRect(px, p.y, p.w, p.h);

      ctx.fillStyle = p.unstable ? "#bae6fd" : "#e0f2fe";
      ctx.fillRect(px, p.y, p.w, 6);
      ctx.fillStyle = p.unstable && p.state === "cracking" ? "#facc15" : "#7dd3fc";
      ctx.fillRect(px, p.y + 6, p.w, 3);

      // Draw cracks on unstable platforms
      if (p.unstable) {
        ctx.strokeStyle = p.state === "cracking" ? "#fde047" : "rgba(186, 230, 253, 0.65)";
        ctx.lineWidth = p.state === "cracking" ? 2 : 1.3;
        ctx.beginPath();
        ctx.moveTo(px + p.w * 0.25, p.y + 2);
        ctx.lineTo(px + p.w * 0.32, p.y + p.h * 0.6);
        ctx.lineTo(px + p.w * 0.28, p.y + p.h);
        ctx.moveTo(px + p.w * 0.68, p.y + 2);
        ctx.lineTo(px + p.w * 0.6, p.y + p.h * 0.7);
        ctx.lineTo(px + p.w * 0.66, p.y + p.h);
        ctx.stroke();
      }

      ctx.strokeStyle = p.unstable ? "rgba(250, 204, 21, 0.45)" : "rgba(103, 232, 249, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px, p.y, p.w, p.h);
    }
  }

  renderMagneticFieldArcs(ctx, time) {
    const blocks = this.levelData.blocks;
    ctx.save();
    for (let i = 0; i < blocks.length; i++) {
      for (let j = i + 1; j < blocks.length; j++) {
        const a = blocks[i];
        const b = blocks[j];
        if (Math.abs(a.y - b.y) > 28) continue;

        const ax = a.x + a.w / 2;
        const ay = a.y + a.h / 2;
        const bx = b.x + b.w / 2;
        const by = b.y + b.h / 2;
        const dist = Math.hypot(bx - ax, by - ay);
        if (dist > 145) continue;

        const opposite = a.polarity !== b.polarity;
        ctx.strokeStyle = opposite ? "rgba(168, 85, 247, 0.78)" : "rgba(244, 63, 94, 0.78)";
        ctx.lineWidth = 2;
        const midX = (ax + bx) / 2;
        const midY = (ay + by) / 2 + Math.sin(time * 20 + i) * (opposite ? 7 : -11);

        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo(midX, midY, bx, by);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  renderExitGate(ctx, time) {
    const gate = this.levelData.exitGate;
    const allLocked = this.levelData.solenoids.every((s) => s.locked);

    ctx.save();
    const cx = gate.x + gate.w / 2;
    const cy = gate.y + gate.h / 2;

    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = allLocked ? "#34d399" : "#475569";
    ctx.lineWidth = 3;
    roundRectPath(ctx, gate.x, gate.y, gate.w, gate.h, 14);
    ctx.fill();
    ctx.stroke();

    const pulse = 0.65 + 0.25 * Math.sin(time * 4);
    const portalGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 34);
    if (allLocked) {
      portalGrad.addColorStop(0, `rgba(209, 250, 229, ${pulse})`);
      portalGrad.addColorStop(0.55, "rgba(52, 211, 153, 0.7)");
      portalGrad.addColorStop(1, "rgba(56, 189, 248, 0.12)");
    } else {
      portalGrad.addColorStop(0, "rgba(100, 116, 139, 0.35)");
      portalGrad.addColorStop(1, "rgba(15, 23, 42, 0.1)");
    }

    ctx.fillStyle = portalGrad;
    roundRectPath(ctx, gate.x + 8, gate.y + 10, gate.w - 16, gate.h - 14, 10);
    ctx.fill();

    ctx.font = "800 10px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = allLocked ? "#6ee7b7" : "#94a3b8";
    ctx.fillText(allLocked ? "EXIT OPEN" : "LOCKED", cx, gate.y - 8);
    ctx.restore();
  }
}

/* ============================================================================
 * HELPERS
 * ============================================================================ */
function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawMountainLayer(ctx, baseY, peakH, color, alpha, xs) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, CANVAS_H);
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    const y = i % 2 === 0 ? baseY : baseY - peakH * (0.65 + ((i * 37) % 35) / 100);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(CANVAS_W, CANVAS_H);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawIceCrystalCluster(ctx, x, groundY, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.36;
  ctx.beginPath();
  ctx.moveTo(x - 10, groundY);
  ctx.lineTo(x - 4, groundY - 26);
  ctx.lineTo(x + 2, groundY);
  ctx.moveTo(x, groundY);
  ctx.lineTo(x + 7, groundY - 36);
  ctx.lineTo(x + 14, groundY);
  ctx.fill();
  ctx.restore();
}

function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const mins = String(Math.floor(s / 60)).padStart(2, "0");
  const secs = String(s % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

/* ============================================================================
 * BOOTSTRAP
 * ============================================================================ */
window.addEventListener("DOMContentLoaded", () => {
  window.glacierSolenoidGame = new Game();
});
