import { Client, GatewayIntentBits } from 'discord.js';
import { config } from './config.js';

/**
 * Discord bot integration
 * Provides command interface to control the Minecraft bot
 */
export class DiscordBot {
  constructor(minecraftBot, farmingController, movementController, foodController) {
    this.mcBot = minecraftBot;
    this.farming = farmingController;
    this.movement = movementController;
    this.food = foodController;
    this.client = null;
    this.targetChannel = null;
  }

  /**
   * Initialize and start Discord bot
   */
  async start() {
    if (!config.discord.token) {
      console.log('[Discord] No token provided, skipping Discord integration');
      return;
    }

    this.client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent
      ]
    });

    this.setupEventHandlers();

    try {
      await this.client.login(config.discord.token);
      console.log('[Discord] Bot logged in successfully');
    } catch (error) {
      console.error('[Discord] Failed to login:', error);
    }
  }

  /**
   * Set up Discord event handlers
   */
  setupEventHandlers() {
    this.client.on('ready', () => {
      console.log(`[Discord] Logged in as ${this.client.user.tag}`);
      
      // Get target channel
      if (config.discord.channelId) {
        this.targetChannel = this.client.channels.cache.get(config.discord.channelId);
        if (this.targetChannel) {
          console.log(`[Discord] Target channel: #${this.targetChannel.name}`);
        }
      }
    });

    this.client.on('messageCreate', async (message) => {
      // Ignore bot messages
      if (message.author.bot) return;

      // Only respond to messages in the target channel if set
      if (config.discord.channelId && message.channel.id !== config.discord.channelId) {
        return;
      }

      await this.handleCommand(message);
    });

    this.client.on('error', (error) => {
      console.error('[Discord] Error:', error);
    });
  }

  /**
   * Handle Discord commands
   */
  async handleCommand(message) {
    const content = message.content.trim();

    // !say command - only way to make bot chat in-game
    if (content.startsWith('!say ')) {
      const text = content.substring(5);
      this.mcBot.sendChat(text);
      await message.reply(`✅ Bot said: ${text}`);
      return;
    }

    // !inv command - Show inventory
    if (content === '!inv') {
      const inventory = this.mcBot.bot.inventory.items();
      
      if (inventory.length === 0) {
        await message.reply('📦 Inventory is empty');
        return;
      }

      // Group items by type and count
      const itemCounts = {};
      for (const item of inventory) {
        if (itemCounts[item.name]) {
          itemCounts[item.name] += item.count;
        } else {
          itemCounts[item.name] = item.count;
        }
      }

      // Format inventory
      const inventoryText = Object.entries(itemCounts)
        .map(([name, count]) => `• ${count}x ${name.replace(/_/g, ' ')}`)
        .join('\n');

      const embed = {
        color: 0x8b4513,
        title: '📦 Bot Inventory',
        description: inventoryText,
        footer: { text: `Total: ${inventory.length} stacks` },
        timestamp: new Date()
      };

      await message.reply({ embeds: [embed] });
      return;
    }

    // !inv command - Show inventory
    if (content === '!inv') {
      const inventory = this.mcBot.bot.inventory.items();
      
      if (inventory.length === 0) {
        await message.reply('📦 Inventory is empty');
        return;
      }

      // Group items by type and count
      const itemCounts = {};
      for (const item of inventory) {
        if (itemCounts[item.name]) {
          itemCounts[item.name] += item.count;
        } else {
          itemCounts[item.name] = item.count;
        }
      }

      // Format inventory
      const inventoryText = Object.entries(itemCounts)
        .map(([name, count]) => `• ${count}x ${name.replace(/_/g, ' ')}`)
        .join('\n');

      const embed = {
        color: 0x8b4513,
        title: '📦 Bot Inventory',
        description: inventoryText,
        footer: { text: `Total: ${inventory.length} stacks` },
        timestamp: new Date()
      };

      await message.reply({ embeds: [embed] });
      return;
    }

    // !status command
    if (content === '!status') {
      const status = this.mcBot.getStatus();
      const farmStatus = this.farming.getStatus();
      const foodStatus = this.food.getStatus();
      
      if (!status.connected) {
        await message.reply('❌ Bot is not connected');
        return;
      }

      const embed = {
        color: 0x00ff00,
        title: '🤖 Bot Status',
        fields: [
          { name: 'Username', value: status.username || 'N/A', inline: true },
          { name: 'Health', value: status.health?.toFixed(1) || 'N/A', inline: true },
          { name: 'Food', value: `${status.food?.toFixed(1) || 'N/A'} (${foodStatus.percentage}%)`, inline: true },
          { name: 'Position', value: status.position ? `${status.position.x.toFixed(1)}, ${status.position.y.toFixed(1)}, ${status.position.z.toFixed(1)}` : 'N/A', inline: false },
          { name: 'Farming', value: farmStatus.active ? '✅ Active' : '❌ Inactive', inline: true },
          { name: 'Auto-Eat', value: foodStatus.active ? '✅ Active' : '❌ Inactive', inline: true }
        ],
        timestamp: new Date()
      };

      await message.reply({ embeds: [embed] });
      return;
    }

    // !farm start command
    if (content === '!farm start') {
      try {
        await this.farming.start();
        await message.reply('🌾 Farming started!');
      } catch (error) {
        await message.reply(`❌ Error: ${error.message}`);
      }
      return;
    }

    // !farm stop command
    if (content === '!farm stop') {
      this.farming.stop();
      await message.reply('🛑 Farming stopped!');
      return;
    }

    // !goto command
    if (content.startsWith('!goto ')) {
      const args = content.substring(6).split(' ');
      if (args.length !== 3) {
        await message.reply('❌ Usage: !goto <x> <y> <z>');
        return;
      }

      const [x, y, z] = args.map(parseFloat);
      if (isNaN(x) || isNaN(y) || isNaN(z)) {
        await message.reply('❌ Invalid coordinates');
        return;
      }

      try {
        await message.reply(`🚶 Going to ${x}, ${y}, ${z}...`);
        await this.movement.goToPosition(x, y, z);
        await message.reply('✅ Arrived!');
      } catch (error) {
        await message.reply(`❌ Error: ${error.message}`);
      }
      return;
    }

    // !stop command
    if (content === '!stop') {
      this.movement.stop();
      await message.reply('🛑 Stopped movement');
      return;
    }

    // !follow command
    if (content.startsWith('!follow ')) {
      const playerName = content.substring(8).trim();
      try {
        await message.reply(`👣 Following ${playerName}...`);
        await this.movement.followPlayer(playerName);
      } catch (error) {
        await message.reply(`❌ Error: ${error.message}`);
      }
      return;
    }

    // !drop command - Drop items from inventory
    if (content.startsWith('!drop ')) {
      const args = content.substring(6).trim().split(' ');
      
      if (args.length < 1) {
        await message.reply('❌ Usage: `!drop <item_name> [amount]` or `!drop all <item_name>`');
        return;
      }

      let itemName, amount;
      
      if (args[0].toLowerCase() === 'all') {
        // !drop all <item_name>
        itemName = args.slice(1).join('_').toLowerCase();
        amount = 'all';
      } else {
        // !drop <item_name> [amount]
        // Check if last arg is a number
        const lastArg = args[args.length - 1];
        if (!isNaN(parseInt(lastArg)) && args.length > 1) {
          amount = parseInt(lastArg);
          itemName = args.slice(0, -1).join('_').toLowerCase();
        } else {
          itemName = args.join('_').toLowerCase();
          amount = 1; // Default to 1 if no amount specified
        }
      }

      try {
        const inventory = this.mcBot.bot.inventory.items();
        const items = inventory.filter(item => item.name.toLowerCase().includes(itemName));

        if (items.length === 0) {
          await message.reply(`❌ No items matching "${itemName}" found in inventory`);
          return;
        }

        let totalDropped = 0;
        
        for (const item of items) {
          if (amount === 'all') {
            // Drop all of this item
            await this.mcBot.bot.tossStack(item);
            totalDropped += item.count;
          } else {
            // Drop specific amount
            const toDrop = Math.min(amount - totalDropped, item.count);
            if (toDrop > 0) {
              await this.mcBot.bot.toss(item.type, null, toDrop);
              totalDropped += toDrop;
            }
            if (totalDropped >= amount) break;
          }
          await new Promise(r => setTimeout(r, 100)); // Small delay between drops
        }

        await message.reply(`✅ Dropped ${totalDropped}x ${itemName.replace(/_/g, ' ')}`);
      } catch (error) {
        await message.reply(`❌ Error dropping items: ${error.message}`);
      }
      return;
    }

    // !help command
    if (content === '!help') {
      const helpText = `
**🤖 Minecraft Bot Commands**

**Chat:**
\`!say <message>\` - Make bot say something in-game

**Status:**
\`!status\` - Show bot status
\`!inv\` - Show bot inventory

**Farming:**
\`!farm start\` - Start automatic farming
\`!farm stop\` - Stop automatic farming

**Movement:**
\`!goto <x> <y> <z>\` - Move to coordinates
\`!follow <player>\` - Follow a player
\`!stop\` - Stop current movement

**Items:**
\`!drop <item> [amount]\` - Drop items (e.g. \`!drop diamond 5\`)
\`!drop all <item>\` - Drop all of an item (e.g. \`!drop all wheat\`)

**Help:**
\`!help\` - Show this help message
      `;
      await message.reply(helpText);
      return;
    }
  }

  /**
   * Send a message to the Discord channel
   */
  async sendMessage(text) {
    if (this.targetChannel) {
      try {
        await this.targetChannel.send(text);
      } catch (error) {
        console.error('[Discord] Failed to send message:', error);
      }
    }
  }

  /**
   * Stop Discord bot
   */
  async stop() {
    if (this.client) {
      await this.client.destroy();
      console.log('[Discord] Bot stopped');
    }
  }
}
