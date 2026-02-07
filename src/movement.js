import pathfinder from 'mineflayer-pathfinder';
const { goals } = pathfinder;
import { Vec3 } from 'vec3';

/**
 * Movement utilities using mineflayer-pathfinder
 * Provides A* pathfinding, sprinting, jumping, and parkour capabilities
 */
export class MovementController {
  constructor(bot) {
    this.bot = bot;
  }

  /**
   * Reset all control states - important to prevent stuck states
   */
  resetControlStates() {
    this.bot.setControlState('forward', false);
    this.bot.setControlState('back', false);
    this.bot.setControlState('left', false);
    this.bot.setControlState('right', false);
    this.bot.setControlState('jump', false);
    this.bot.setControlState('sprint', false);
    this.bot.setControlState('sneak', false);
  }

  /**
   * Simple walk to a position without pathfinder
   * Better for farming on farmland where pathfinder gets stuck
   * @param {number} x - Target X
   * @param {number} y - Target Y
   * @param {number} z - Target Z
   * @param {number} range - Stop when within this distance
   * @param {number} timeout - Max time to walk (ms)
   * @returns {Promise<boolean>} - True if reached, false if timeout
   */
  async simpleWalkTo(x, y, z, range = 2, timeout = 8000) {
    const targetPos = new Vec3(x, y, z);
    const startTime = Date.now();
    let lastPos = this.bot.entity.position.clone();
    let stuckCount = 0;
    
    return new Promise((resolve) => {
      // Reset control states first
      this.resetControlStates();
      
      // Look at target once at the start
      this.bot.lookAt(new Vec3(x, this.bot.entity.position.y + 1.6, z));
      
      // Start moving forward
      this.bot.setControlState('forward', true);
      
      const checkInterval = setInterval(() => {
        const currentPos = this.bot.entity.position;
        const distance = currentPos.distanceTo(targetPos);
        
        // Check if reached
        if (distance <= range) {
          clearInterval(checkInterval);
          this.resetControlStates();
          resolve(true);
          return;
        }
        
        // Check timeout
        if (Date.now() - startTime > timeout) {
          clearInterval(checkInterval);
          this.resetControlStates();
          resolve(false);
          return;
        }
        
        // Check if stuck (moved less than 0.1 blocks)
        const movedDistance = currentPos.distanceTo(lastPos);
        if (movedDistance < 0.1) {
          stuckCount++;
          if (stuckCount >= 3) {
            // Try jumping to unstuck
            this.bot.setControlState('jump', true);
            setTimeout(() => {
              this.bot.setControlState('jump', false);
            }, 200);
            stuckCount = 0;
          }
        } else {
          stuckCount = 0;
        }
        lastPos = currentPos.clone();
        
        // Only update look direction occasionally (every ~450ms = 3 checks)
        // This reduces the "nhích nhích" jittering
        if (stuckCount === 0 && Math.random() < 0.3) {
          this.bot.lookAt(new Vec3(x, currentPos.y + 1.6, z));
        }
        
        // Jump if need to go up
        const dy = y - currentPos.y;
        if (dy > 0.5 || this.bot.entity.isCollidedHorizontally) {
          this.bot.setControlState('jump', true);
        }
        
      }, 150); // Check every 150ms
    });
  }

  /**
   * Simple walk to a block
   */
  async simpleWalkToBlock(block, range = 2, timeout = 8000) {
    if (!block) {
      throw new Error('Block is null or undefined');
    }
    return this.simpleWalkTo(
      block.position.x + 0.5,
      block.position.y,
      block.position.z + 0.5,
      range,
      timeout
    );
  }

  /**
   * Go to a specific block position
   */
  async goToPosition(x, y, z) {
    const goal = new goals.GoalBlock(x, y, z);
    await this.bot.pathfinder.goto(goal);
  }

  /**
   * Go near a specific position (within range)
   */
  async goNear(x, y, z, range = 1) {
    const goal = new goals.GoalNear(x, y, z, range);
    await this.bot.pathfinder.goto(goal);
  }

  /**
   * Go to a specific block entity
   */
  async goToBlock(block, range = 1) {
    if (!block) {
      throw new Error('Block is null or undefined');
    }
    const goal = new goals.GoalNear(block.position.x, block.position.y, block.position.z, range);
    await this.bot.pathfinder.goto(goal);
  }

  /**
   * Follow a player
   */
  async followPlayer(playerName, range = 3) {
    const player = this.bot.players[playerName]?.entity;
    if (!player) {
      throw new Error(`Player ${playerName} not found`);
    }
    const goal = new goals.GoalFollow(player, range);
    await this.bot.pathfinder.goto(goal);
  }

  /**
   * Stop current pathfinding
   */
  stop() {
    this.bot.pathfinder.setGoal(null);
  }

  /**
   * Check if pathfinding is currently active
   */
  isMoving() {
    return this.bot.pathfinder.isMoving();
  }

  /**
   * Get distance to a position
   */
  distanceTo(x, y, z) {
    const pos = this.bot.entity.position;
    return Math.sqrt(
      Math.pow(pos.x - x, 2) +
      Math.pow(pos.y - y, 2) +
      Math.pow(pos.z - z, 2)
    );
  }

  /**
   * Get distance to a block
   */
  distanceToBlock(block) {
    return this.bot.entity.position.distanceTo(block.position);
  }

  /**
   * Jump
   */
  jump() {
    this.bot.setControlState('jump', true);
    setTimeout(() => {
      this.bot.setControlState('jump', false);
    }, 100);
  }

  /**
   * Sprint toggle
   */
  setSprint(enabled) {
    this.bot.setControlState('sprint', enabled);
  }
}
