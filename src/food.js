import { Vec3 } from 'vec3';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Food Controller - Auto-eat from food storage chest
 * Keeps food in slot 0 (first hotbar slot)
 */
export class FoodController {
  constructor(bot, movementController, farmingController) {
    this.bot = bot;
    this.movement = movementController;
    this.farming = farmingController;
    this.isActive = false;
    this.checkInterval = null;
    this.settings = null;
    this.FOOD_SLOT = 36; // Slot 0 in hotbar (inventory slot 36)
  }

  /**
   * Initialize food controller
   */
  initialize() {
    this.loadSettings();
    console.log('[Food] Controller initialized - Food slot: 0');
  }

  /**
   * Load settings.json
   */
  loadSettings() {
    try {
      const settingsPath = join(__dirname, '..', 'settings.json');
      const data = readFileSync(settingsPath, 'utf8');
      this.settings = JSON.parse(data);
    } catch (error) {
      console.error('[Food] Failed to load settings.json:', error.message);
      this.settings = {};
    }
  }

  /**
   * Start auto-eat monitoring
   */
  start() {
    if (this.isActive) {
      console.log('[Food] Auto-eat already active');
      return;
    }

    this.isActive = true;
    console.log('[Food] Auto-eat started');

    // Check hunger every 10 seconds
    this.checkInterval = setInterval(async () => {
      if (this.isActive) {
        await this.checkHunger();
      }
    }, 10000);
  }

  /**
   * Stop auto-eat monitoring
   */
  stop() {
    this.isActive = false;
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
    }
    console.log('[Food] Auto-eat stopped');
  }

  /**
   * Check hunger level and eat if needed
   */
  async checkHunger() {
    const currentFood = this.bot.food;
    const hungerThreshold = 10; // 10/20 (50%)

    if (currentFood <= hungerThreshold) {
      console.log(`[Food] Hunger low: ${currentFood}/20 - Pausing farm to eat...`);
      
      // Pause farming
      const wasFarming = this.farming && this.farming.isActive;
      if (wasFarming) {
        this.farming.pause();
      }

      // Ensure we have food
      await this.ensureFoodInSlot();

      // Eat until full
      await this.eatFromSlot();

      // Resume farming
      if (wasFarming) {
        this.farming.resume();
      }
    }
    // If not hungry, do nothing - don't interrupt farming
  }

  /**
   * Ensure slot 0 always has food
   */
  async ensureFoodInSlot() {
    // Check if we already have ANY food in inventory
    const foodTypes = this.getFoodTypes();
    const hasFood = this.bot.inventory.items().some(item => foodTypes.includes(item.name));
    
    if (hasFood) {
      return; // Already has food, don't get more
    }

    // Get food from storage chest
    console.log('[Food] Getting food from storage...');
    await this.getFoodFromChest();
  }

  /**
   * Get food from storage chest and put in slot 0
   */
  async getFoodFromChest() {
    if (!this.settings.foodStorageChest || this.settings.foodStorageChest.length === 0) {
      console.log('[Food] ⚠ No food storage chest configured');
      return;
    }

    for (const chestPos of this.settings.foodStorageChest) {
      if (!this.isActive) break;

      const chestVec = new Vec3(chestPos.x, chestPos.y, chestPos.z);
      const chest = this.bot.blockAt(chestVec);

      if (!chest || !chest.name.includes('chest')) continue;

      try {
        await this.safeGoToBlock(chest, 3);
        
        // Stop and look at chest before opening
        this.movement.stop();
        this.movement.resetControlStates();
        await this.bot.lookAt(chest.position.offset(0.5, 0.5, 0.5));
        await this.sleep(300);
        
        const chestWindow = await this.bot.openContainer(chest);

        // Find food in chest
        const foodTypes = this.getFoodTypes();
        let foodItem = null;
        
        for (const foodType of foodTypes) {
          foodItem = chestWindow.containerItems().find(item => item.name === foodType);
          if (foodItem) break;
        }

        if (foodItem) {
          const amount = Math.min(foodItem.count, 16);
          await chestWindow.withdraw(foodItem.type, null, amount);
          console.log(`[Food] Got ${amount}x ${foodItem.name}`);
          chestWindow.close();
          await this.sleep(500);
          return true;
        }

        chestWindow.close();
        await this.sleep(500);
      } catch (error) {
        console.error('[Food] Error getting food:', error.message);
        await this.sleep(1000);
      }
    }

    console.log('[Food] ⚠ No food in storage chest!');
    return false;
  }

  /**
   * Eat food from slot 0 until full
   */
  async eatFromSlot() {
    const targetFood = 18; // Eat until 18/20 (90%)
    let attempts = 0;
    const maxAttempts = 5;

    while (this.bot.food < targetFood && attempts < maxAttempts) {
      attempts++;
      
      // Find any food in inventory
      const foodTypes = this.getFoodTypes();
      let foodItem = null;
      
      for (const foodType of foodTypes) {
        foodItem = this.bot.inventory.items().find(item => item.name === foodType);
        if (foodItem) break;
      }
      
      if (!foodItem) {
        console.log('[Food] ⚠ No food in inventory!');
        break;
      }

      try {
        await this.bot.equip(foodItem, 'hand');
        await this.bot.consume();
        console.log(`[Food] Ate ${foodItem.name}, hunger: ${this.bot.food}/20`);
        await this.sleep(1000);
      } catch (error) {
        console.error('[Food] Error eating:', error.message);
        break;
      }
    }

    console.log(`[Food] ✓ Eating complete, hunger: ${this.bot.food}/20`);
  }

  /**
   * Get list of food types (priority order)
   */
  getFoodTypes() {
    return [
      'cooked_beef',
      'cooked_porkchop',
      'cooked_chicken',
      'cooked_mutton',
      'bread',
      'baked_potato',
      'golden_carrot',
      'apple',
      'cooked_salmon',
      'cooked_cod'
    ];
  }

  /**
   * Check if item is food
   */
  isFood(itemName) {
    return this.getFoodTypes().includes(itemName);
  }

  /**
   * Get current food status
   */
  getStatus() {
    return {
      active: this.isActive,
      currentFood: this.bot.food,
      maxFood: 20,
      percentage: ((this.bot.food / 20) * 100).toFixed(1)
    };
  }

  /**
   * Safe movement to block with timeout
   */
  /**
   * Safe movement to block with timeout
   * Food chest operations use pathfinder (safe, not on farmland)
   */
  async safeGoToBlock(block, range = 1, timeout = 10000) {
    // Reset control states first to prevent stuck
    this.movement.resetControlStates();
    
    return new Promise(async (resolve, reject) => {
      const timeoutId = setTimeout(() => {
        this.movement.stop();
        this.movement.resetControlStates();
        reject(new Error('Movement timeout'));
      }, timeout);

      try {
        await this.movement.goToBlock(block, range);
        clearTimeout(timeoutId);
        resolve();
      } catch (err) {
        clearTimeout(timeoutId);
        reject(err);
      }
    });
  }

  /**
   * Sleep helper
   */
  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
