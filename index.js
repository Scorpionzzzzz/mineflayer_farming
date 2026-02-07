import { MinecraftBot } from './src/bot.js';
import { MovementController } from './src/movement.js';
import { FarmingController } from './src/farming.js';
import { FoodController } from './src/food.js';
import { DiscordBot } from './src/discord.js';
import { config } from './src/config.js';
import { createServer } from 'http';

// Keep-alive HTTP server for Render.com free tier
const PORT = process.env.PORT || 3000;
createServer((req, res) => {
  res.writeHead(200);
  res.end('OK');
}).listen(PORT, () => {
  console.log(`[KeepAlive] HTTP server listening on port ${PORT}`);
});

/**
 * Main entry point
 * Initializes all modules and starts the bot
 */
class Application {
  constructor() {
    this.mcBot = null;
    this.movement = null;
    this.farming = null;
    this.food = null;
    this.discord = null;
    this.isInitialized = false;
    this.autoFarmEnabled = config.farming.enabled; // Track if auto-farm should be enabled
    this.reconnectTimer = null;
    this.reconnectDelayMs = 5 * 60 * 1000; // 5 minutes
    this.isReconnecting = false;
  }

  /**
   * Initialize and start all systems
   */
  async start() {
    console.log('=== Minecraft Bot Starting ===');
    console.log(`Server: ${config.minecraft.host}:${config.minecraft.port}`);
    console.log(`Username: ${config.minecraft.username}`);
    console.log(`Version: ${config.minecraft.version}`);
    console.log('==============================\n');

    try {
      // Create Minecraft bot and attach handlers
      await this.createAndAttachBot();

      // Handle graceful shutdown
      this.setupShutdownHandlers();

    } catch (error) {
      console.error('[App] Failed to start:', error);
      process.exit(1);
    }
  }

  /**
   * Create bot instance and attach all event handlers (spawn/reconnect)
   */
  async createAndAttachBot() {
    // Create Minecraft bot
    this.mcBot = new MinecraftBot();
    const bot = this.mcBot.createBot();

    // Use 'on' instead of 'once' to handle reconnects
    bot.on('spawn', async () => {
      console.log('[App] Bot spawned, initializing modules...');

      // Clear any pending reconnect
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      this.isReconnecting = false;

      // Initialize movement controller (always recreate on spawn)
      this.movement = new MovementController(bot);
      console.log('[App] Movement controller initialized');

      if (!this.isInitialized) {
        // First spawn - full initialization
        
        // Initialize farming controller
        this.farming = new FarmingController(bot, this.movement);
        this.farming.initialize();

        // Initialize food controller (with farming reference to avoid conflicts)
        this.food = new FoodController(bot, this.movement, this.farming);
        this.food.initialize();
        this.food.start(); // Start auto-eat

        // Initialize Discord bot
        this.discord = new DiscordBot(this.mcBot, this.farming, this.movement, this.food);
        await this.discord.start();

        this.isInitialized = true;
        console.log('[App] All modules initialized successfully!');
      } else {
        // Reconnect - reinitialize controllers with new bot state
        console.log('[App] Reconnected! Reinitializing controllers...');
        
        // Reinitialize farming controller
        this.farming.bot = bot;
        this.farming.movement = this.movement;
        this.farming.initialize();
        
        // Reinitialize food controller
        this.food.bot = bot;
        this.food.movement = this.movement;
        this.food.initialize();
        this.food.start();
        
        console.log('[App] Controllers reinitialized');
      }

      // Auto-start farming if enabled (after any spawn/reconnect)
      if (this.autoFarmEnabled) {
        setTimeout(() => {
          if (!this.farming.isActive) {
            console.log('[App] Auto-starting farming...');
            this.farming.start();
          }
        }, 5000); // Wait 5 seconds after spawn
      }
    });

    // Schedule reconnect on disconnects
    bot.on('end', () => {
      this.scheduleReconnect('end');
    });
    bot.on('kicked', () => {
      this.scheduleReconnect('kicked');
    });
    bot.on('error', () => {
      this.scheduleReconnect('error');
    });
  }

  /**
   * Schedule reconnect every 5 minutes after disconnect
   */
  scheduleReconnect(reason) {
    if (this.isReconnecting || this.reconnectTimer) {
      return;
    }

    console.log(`[App] Disconnected (${reason}). Reconnecting in 5 minutes...`);
    this.isReconnecting = true;

    this.reconnectTimer = setTimeout(async () => {
      console.log('[App] Attempting reconnect...');
      try {
        await this.createAndAttachBot();
      } catch (err) {
        console.error('[App] Reconnect failed:', err.message);
        // Schedule next attempt
        this.isReconnecting = false;
        this.scheduleReconnect('retry');
      }
    }, this.reconnectDelayMs);
  }

  /**
   * Set up graceful shutdown handlers
   */
  setupShutdownHandlers() {
    const shutdown = async () => {
      console.log('\n[App] Shutting down...');

      if (this.farming) {
        this.farming.stop();
      }

      if (this.food) {
        this.food.stop();
      }

      if (this.discord) {
        await this.discord.stop();
      }

      if (this.mcBot) {
        this.mcBot.disconnect();
      }

      console.log('[App] Shutdown complete');
      process.exit(0);
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  }
}

// Start the application
const app = new Application();
app.start();
