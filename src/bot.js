import mineflayer from 'mineflayer';
import pathfinderPlugin from 'mineflayer-pathfinder';
const { pathfinder, Movements } = pathfinderPlugin;
import minecraftData from 'minecraft-data';
import { config } from './config.js';

export class MinecraftBot {
  constructor() {
    this.bot = null;
    this.mcData = null;
    this.movements = null;
    this.isLoggedIn = false;
    this.lastChatMessage = '';
    this.chatSpamCount = 0;
  }

  /**
   * Create and initialize the Mineflayer bot
   */
  createBot() {
    console.log('[Bot] Creating Minecraft bot...');
    
    this.bot = mineflayer.createBot({
      host: config.minecraft.host,
      port: config.minecraft.port,
      username: config.minecraft.username,
      version: config.minecraft.version,
      auth: 'offline'
    });

    // Load pathfinder plugin
    this.bot.loadPlugin(pathfinder);

    this.setupEventHandlers();
    
    return this.bot;
  }

  /**
   * Set up all event handlers for the bot
   */
  setupEventHandlers() {
    // Bot spawned in the world
    this.bot.on('spawn', async () => {
      console.log('[Bot] Spawned in the world');
      
      // Initialize mcData and movements
      this.mcData = minecraftData(this.bot.version);
      this.movements = new Movements(this.bot, this.mcData);
      
      // Configure movements for farming
      this.configureFarmingMovements();
      
      this.bot.pathfinder.setMovements(this.movements);

      // Auto-login if enabled
      if (config.minecraft.autoLogin && config.minecraft.password && !this.isLoggedIn) {
        await this.performLogin();
      }
    });

    // Bot kicked from server
    this.bot.on('kicked', (reason) => {
      console.log('[Bot] Kicked from server!');
      
      // Try to parse the kick reason
      try {
        if (typeof reason === 'string') {
          console.log('[Bot] Reason:', reason);
        } else if (reason && reason.value) {
          // Parse NBT compound format
          let message = '';
          if (reason.value.text && reason.value.text.value) {
            message = reason.value.text.value;
          }
          if (reason.value.extra && reason.value.extra.value && reason.value.extra.value.value) {
            const parts = reason.value.extra.value.value;
            if (Array.isArray(parts)) {
              message += parts.join('');
            }
          }
          console.log('[Bot] Reason:', message || 'Unknown');
          console.log('[Bot] Full reason:', JSON.stringify(reason, null, 2));
        } else {
          console.log('[Bot] Raw reason:', JSON.stringify(reason, null, 2));
        }
      } catch (err) {
        console.log('[Bot] Could not parse reason:', reason);
      }
    });

    // Bot encountered an error
    this.bot.on('error', (err) => {
      console.error('[Bot] Error:', err);
    });

    // Bot died
    this.bot.on('death', () => {
      console.log('[Bot] Died! Respawning...');
      this.bot.respawn();
    });

    // Chat message received - LOG ONLY, DO NOT ECHO
    this.bot.on('messagestr', (message) => {
      // Filter spam messages (repeated health/mana stats, etc.)
      const spamPatterns = [
        /^\d+\/\d+❤/,  // Health/mana stats
        /^20\/20❤/,    // Specific health spam
      ];
      
      const isSpam = spamPatterns.some(pattern => pattern.test(message));
      
      if (isSpam) {
        // Skip logging spam messages
        return;
      }
      
      // Also filter duplicate consecutive messages
      if (message === this.lastChatMessage) {
        this.chatSpamCount++;
        if (this.chatSpamCount > 2) {
          return; // Don't log if repeated more than 2 times
        }
      } else {
        this.chatSpamCount = 0;
        this.lastChatMessage = message;
      }
      
      console.log('[Chat]', message);
    });

    // Health updates (commented to reduce spam)
    // this.bot.on('health', () => {
    //   console.log(`[Bot] Health: ${this.bot.health.toFixed(1)}, Food: ${this.bot.food.toFixed(1)}`);
    // });

    // Auto-accept resource pack
    this.bot.on('resourcePack', (url, hash) => {
      console.log('[Bot] Server sent resource pack');
      console.log('[Bot] URL:', url);
      console.log('[Bot] Accepting resource pack...');
      this.bot.acceptResourcePack();
    });

    // Handle path_reset events for stuck recovery
    this.bot.on('path_reset', (reason) => {
      if (reason === 'stuck') {
        const pos = this.bot.entity.position;
        const vel = this.bot.entity.velocity;
        console.log(`[Bot] STUCK at pos=(${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)})`);
        console.log(`[Bot] velocity=(${vel.x.toFixed(2)}, ${vel.y.toFixed(2)}, ${vel.z.toFixed(2)})`);
        console.log(`[Bot] isCollidedHorizontally=${this.bot.entity.isCollidedHorizontally}, onGround=${this.bot.entity.onGround}`);
        
        // Check what blocks are around the bot
        const blockBelow = this.bot.blockAt(pos.offset(0, -1, 0));
        const blockAtFeet = this.bot.blockAt(pos.offset(0, 0, 0));
        const blockAtHead = this.bot.blockAt(pos.offset(0, 1, 0));
        console.log(`[Bot] Blocks: below=${blockBelow?.name}, feet=${blockAtFeet?.name}, head=${blockAtHead?.name}`);
        
        // Try jumping to get unstuck
        this.bot.setControlState('jump', true);
        setTimeout(() => {
          this.bot.setControlState('jump', false);
        }, 500);
      } else {
        console.log(`[Bot] Path reset: ${reason}`);
      }
    });
  }

  /**
   * Configure Movements for farming on farmland
   * Allows bot to walk through crops without avoiding them
   */
  configureFarmingMovements() {
    if (!this.movements || !this.mcData) return;

    // Allow walking through crops (they have empty hitbox)
    // Remove crops from blocksToAvoid if they were added
    const cropBlocks = ['wheat', 'potatoes', 'carrots', 'beetroots'];
    for (const cropName of cropBlocks) {
      const block = this.mcData.blocksByName[cropName];
      if (block) {
        this.movements.blocksToAvoid.delete(block.id);
      }
    }

    // Allow sprinting (faster movement)
    this.movements.allowSprinting = true;
    
    // Allow parkour to jump over small gaps
    this.movements.allowParkour = true;
    
    // Don't dig blocks while pathfinding (we want to walk around, not destroy)
    this.movements.canDig = false;
    
    // Don't place blocks
    this.movements.allow1by1towers = false;

    console.log('[Bot] Movements configured for farming');
  }

  /**
   * Perform automatic login
   */
  async performLogin() {
    try {
      await this.sleep(1000); // Wait 1 second before login
      this.bot.chat(`/login ${config.minecraft.password}`);
      this.isLoggedIn = true;
      console.log('[Bot] ✓ Logged in');
    } catch (error) {
      console.error('[Bot] Login failed:', error);
    }
  }

  /**
   * Send a chat message (used only by Discord !say command)
   */
  sendChat(message) {
    if (this.bot) {
      this.bot.chat(message);
      console.log('[Bot] Sent message:', message);
    }
  }

  /**
   * Get bot status
   */
  getStatus() {
    if (!this.bot) {
      return { connected: false };
    }

    return {
      connected: true,
      username: this.bot.username,
      health: this.bot.health,
      food: this.bot.food,
      position: this.bot.entity?.position,
      dimension: this.bot.game?.dimension,
      gameMode: this.bot.game?.gameMode
    };
  }

  /**
   * Disconnect the bot
   */
  disconnect() {
    if (this.bot) {
      this.bot.quit();
      console.log('[Bot] Disconnected');
    }
  }

  /**
   * Utility sleep function
   */
  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
