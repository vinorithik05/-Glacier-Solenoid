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

