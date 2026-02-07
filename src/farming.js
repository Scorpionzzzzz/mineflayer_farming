import { Vec3 } from 'vec3';
import minecraftData from 'minecraft-data';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Advanced Farming Controller - Implements 4-Phase Farming Logic
 * Phase 1: Total Maturity Verification
 * Phase 2: Systematic Harvest & Whitelist Looting
 * Phase 3: Chest Pooling & Inventory Management
 * Phase 4: Gap-Filling Replanting
 */
export class FarmingController {
  constructor(bot, movementController) {
    this.bot = bot;
    this.movement = movementController;
    this.mcData = null;
    this.isActive = false;
    this.isBusy = false; // Lock to prevent multiple cycles running simultaneously
    this.farmingInterval = null;
    this.settings = null;
    this.currentFieldIndex = 0;
    this.currentConfigIndex = 0;
  }

  /**
   * Initialize farming controller
   */
  initialize() {
    this.mcData = minecraftData(this.bot.version);
    this.loadSettings();
    console.log('[Farming] Controller initialized');
  }

  /**
   * Load settings.json
   */
  loadSettings() {
    try {
      const settingsPath = join(__dirname, '..', 'settings.json');
      const data = readFileSync(settingsPath, 'utf8');
      this.settings = JSON.parse(data);
      console.log(`[Farming] Loaded ${this.settings.cropConfigs.length} crop configurations`);
    } catch (error) {
      console.error('[Farming] Failed to load settings.json:', error.message);
      this.settings = { cropConfigs: [] };
    }
  }

  /**
   * Start the farming loop
   */
  async start() {
    if (this.isActive) {
      console.log('[Farming] Already active');
      return;
    }

    if (!this.settings || this.settings.cropConfigs.length === 0) {
      console.log('[Farming] No crop configurations found in settings.json');
      return;
    }

    this.isActive = true;
    console.log('[Farming] Starting farming loop');
    
    // Run farming cycle every 8 seconds (increased to prevent overlap)
    this.farmingInterval = setInterval(async () => {
      if (this.isActive && !this.isBusy) {
        await this.farmCycle();
      }
    }, 8000);
  }

  /**
   * Stop the farming loop
   */
  stop() {
    this.isActive = false;
    if (this.farmingInterval) {
      clearInterval(this.farmingInterval);
      this.farmingInterval = null;
    }
    this.movement.stop();
    console.log('[Farming] Stopped farming loop');
  }

  /**
   * Pause farming temporarily (for eating, etc.)
   */
  pause() {
    this.isActive = false;
    console.log('[Farming] Paused');
  }

  /**
   * Resume farming after pause
   */
  resume() {
    if (!this.farmingInterval) {
      console.log('[Farming] Cannot resume - farming was not started');
      return;
    }
    this.isActive = true;
    console.log('[Farming] Resumed');
  }

  /**
   * Main farming cycle - Process one field at a time
   */
  async farmCycle() {
    // Prevent multiple cycles from running simultaneously
    if (this.isBusy) {
      console.log('[Farming] Previous cycle still running, skipping...');
      return;
    }

    this.isBusy = true;

    try {
      if (!this.settings.cropConfigs.length) return;

      // Step 0: Clean up misc items BEFORE farming
      await this.depositMiscItems();

      // Get current crop config
      const cropConfig = this.settings.cropConfigs[this.currentConfigIndex];
      if (!cropConfig || !cropConfig.fields.length) {
        this.nextConfig();
        return;
      }

      // Get current field
      const field = cropConfig.fields[this.currentFieldIndex];
      if (!field) {
        this.nextField();
        return;
      }

      console.log(`[Farming] Processing ${cropConfig.cropType} - ${field.id}`);

      // Execute 4-Phase farming logic
      const allMature = await this.phase1_VerifyMaturity(field, cropConfig.cropType);
      
      if (!allMature) {
        console.log(`[Farming] Field ${field.id} not fully mature, skipping`);
        this.nextField();
        return;
      }

      // Phase 2: Harvest & Collect
      const emptyFarmlands = await this.phase2_HarvestAndCollect(field, cropConfig);

      // Phase 3: Manage Inventory & Chests (pass emptyFarmlands to calculate exact seeds needed)
      await this.phase3_ManageInventory(cropConfig, emptyFarmlands);

      // Phase 4: Replant
      await this.phase4_Replant(field, emptyFarmlands, cropConfig);

      console.log(`[Farming] ✓ Completed ${field.id}`);

      // Move to next field
      this.nextField();

    } catch (error) {
      console.error('[Farming] Error in farm cycle:', error.message);
      this.nextField();
    } finally {
      // Always release the lock
      this.isBusy = false;
    }
  }

  /**
   * PHASE 1: Total Maturity Verification
   * Returns true only if 100% of planted crops in field are at max growth
   */
  async phase1_VerifyMaturity(field, cropType) {
    try {
      const { pos1, pos2 } = field;
      let totalCrops = 0;
      let matureCrops = 0;
      const immatureCrops = [];
      const blocksSeen = {};

      // Scan all blocks in field
      for (let x = Math.min(pos1.x, pos2.x); x <= Math.max(pos1.x, pos2.x); x++) {
        for (let y = Math.min(pos1.y, pos2.y); y <= Math.max(pos1.y, pos2.y); y++) {
          for (let z = Math.min(pos1.z, pos2.z); z <= Math.max(pos1.z, pos2.z); z++) {
            const block = this.bot.blockAt(new Vec3(x, y, z));
            
            // Track what blocks we see
            if (block) {
              const blockName = block.name;
              blocksSeen[blockName] = (blocksSeen[blockName] || 0) + 1;
            }
            
            if (block && block.name === cropType) {
              totalCrops++;
              
              // Check if crop is at maximum growth (age = 7)
              if (block.metadata === 7) {
                matureCrops++;
              } else {
                immatureCrops.push({ pos: `${x},${y},${z}`, age: block.metadata });
              }
            }
          }
        }
      }

      console.log(`[Phase 1] Scanning field from (${Math.min(pos1.x, pos2.x)},${Math.min(pos1.y, pos2.y)},${Math.min(pos1.z, pos2.z)}) to (${Math.max(pos1.x, pos2.x)},${Math.max(pos1.y, pos2.y)},${Math.max(pos1.z, pos2.z)})`);
      console.log(`[Phase 1] Looking for crop type: "${cropType}"`);
      console.log(`[Phase 1] Blocks found in field:`, blocksSeen);

      if (totalCrops === 0) {
        console.log('[Phase 1] No crops found in field');
        return false; // No crops planted yet
      }

      const maturityPercent = (matureCrops / totalCrops * 100).toFixed(1);
      console.log(`[Phase 1] Maturity: ${matureCrops}/${totalCrops} (${maturityPercent}%)`);
      
      if (immatureCrops.length > 0 && immatureCrops.length <= 5) {
        // Uncomment for debugging: console.log(`[Phase 1] Immature crops:`, immatureCrops.slice(0, 5));
      }

      return matureCrops === totalCrops; // 100% mature
    } catch (error) {
      console.error('[Phase 1] Error:', error.message);
      return false;
    }
  }

  /**
   * PHASE 2: Systematic Harvest & Whitelist Looting
   * Returns array of empty farmland positions
   */
  async phase2_HarvestAndCollect(field, cropConfig) {
    const { pos1, pos2 } = field;
    const { cropType, seedType } = cropConfig;
    const emptyFarmlands = [];

    console.log('[Phase 2] Starting harvest...');

    // Step 0: Equip the best Fortune hoe for harvesting
    await this.equipBestFortuneHoe();

    // Step 1: Harvest all mature crops
    let harvestedCount = 0;
    let skipCount = 0;
    
    for (let x = Math.min(pos1.x, pos2.x); x <= Math.max(pos1.x, pos2.x); x++) {
      for (let y = Math.min(pos1.y, pos2.y); y <= Math.max(pos1.y, pos2.y); y++) {
        for (let z = Math.min(pos1.z, pos2.z); z <= Math.max(pos1.z, pos2.z); z++) {
          if (!this.isActive) return emptyFarmlands;

          const pos = new Vec3(x, y, z);
          const block = this.bot.blockAt(pos);
          
          if (block && block.name === cropType && block.metadata === 7) {
            try {
              // Check if already close enough
              const distance = this.bot.entity.position.distanceTo(pos);
              if (distance > 4) {
                // Move to block with longer timeout (10 seconds)
                await this.safeGoToBlock(block, 4, 10000);
              }
              
              // Look at block
              await this.bot.lookAt(pos);
              
              // Harvest
              await this.bot.dig(block);
              harvestedCount++;
              
              await this.sleep(100);
            } catch (err) {
              skipCount++;
              // Only log first few skips
              if (skipCount <= 3) {
                console.log(`[Phase 2] Skipping unreachable crop at ${x},${y},${z}`);
              }
            }
          }
        }
      }
    }

    if (skipCount > 0) {
      console.log(`[Phase 2] Skipped ${skipCount} crops due to movement errors`);
    }
    console.log(`[Phase 2] Harvested ${harvestedCount} crops`);

    // Step 2: Wait for items to spawn
    await this.sleep(800);

    // Step 3: Scan and collect all dropped items with whitelist
    await this.collectDroppedItems(field, cropConfig, [cropType, seedType]);

    // Step 4: Scan for empty farmlands
    for (let x = Math.min(pos1.x, pos2.x); x <= Math.max(pos1.x, pos2.x); x++) {
      for (let y = Math.min(pos1.y, pos2.y); y <= Math.max(pos1.y, pos2.y); y++) {
        for (let z = Math.min(pos1.z, pos2.z); z <= Math.max(pos1.z, pos2.z); z++) {
          const cropPos = new Vec3(x, y, z);
          const cropBlock = this.bot.blockAt(cropPos);
          
          // Check if it's air (crop was harvested)
          if (!cropBlock || cropBlock.name === 'air') {
            const farmlandPos = cropPos.offset(0, -1, 0);
            const farmland = this.bot.blockAt(farmlandPos);
            
            if (farmland && farmland.name === 'farmland') {
              emptyFarmlands.push(cropPos.clone());
            }
          }
        }
      }
    }

    console.log(`[Phase 2] Found ${emptyFarmlands.length} empty farmlands`);
    return emptyFarmlands;
  }

  /**
   * Collect dropped items in field area with whitelist filter
   * Handles full inventory by depositing to chests and continuing
   */
  async collectDroppedItems(field, cropConfig, whitelist) {
    const { pos1, pos2 } = field;
    const minX = Math.min(pos1.x, pos2.x);
    const maxX = Math.max(pos1.x, pos2.x);
    const minY = Math.min(pos1.y, pos2.y);
    const maxY = Math.max(pos1.y, pos2.y);
    const minZ = Math.min(pos1.z, pos2.z);
    const maxZ = Math.max(pos1.z, pos2.z);

    console.log(`[Phase 2] Scanning for dropped items in field area`);

    // Keep collecting until no items left
    let collectRound = 0;
    while (this.isActive && collectRound < 10) {
      collectRound++;

      // Find all item entities in the field area
      const nearbyItems = [];
      
      for (const entity of Object.values(this.bot.entities)) {
        const pos = entity.position;
        
        // Check if within field boundaries (with some padding)
        if (pos.x < minX - 3 || pos.x > maxX + 3) continue;
        if (pos.y < minY - 2 || pos.y > maxY + 4) continue;
        if (pos.z < minZ - 3 || pos.z > maxZ + 3) continue;
        
        // Check if it's an item entity (dropped item)
        // Items have type='other' and name='item'
        if (entity.type === 'other' && entity.name === 'item') {
          nearbyItems.push(entity);
        }
      }

      if (nearbyItems.length === 0) {
        console.log(`[Phase 2] No more items to collect`);
        break;
      }

      console.log(`[Phase 2] Round ${collectRound}: Found ${nearbyItems.length} dropped items`);

      for (const itemEntity of nearbyItems) {
        if (!this.isActive) break;
        
        // Check if item entity still exists
        if (!this.bot.entities[itemEntity.id]) {
          continue; // Item was already picked up or despawned
        }
        
        // Check if inventory is full (less than 4 empty slots)
        const inventorySlots = this.bot.inventory.slots.length;
        const usedSlots = this.bot.inventory.items().length;
        const emptySlots = inventorySlots - usedSlots;

        if (emptySlots < 4) {
          console.log(`[Phase 2] Inventory nearly full (${emptySlots} slots left), depositing to chests...`);
          await this.depositAllItems(cropConfig);
          console.log(`[Phase 2] Resuming item collection...`);
        }
        
        try {
          const itemPos = itemEntity.position;
          
          // Move very close to the item (range 0.5 for auto-pickup)
          await this.safeGoNear(itemPos.x, itemPos.y, itemPos.z, 0.5, 5000);
          
          // Wait longer for auto-pickup (items need time to be collected)
          await this.sleep(600);
          
        } catch (err) {
          // Skip unreachable items
          console.log(`[Phase 2] Skipping unreachable item`);
        }
      }

      // Wait before next scan
      await this.sleep(500);
    }
    
    console.log('[Phase 2] Item collection complete');
  }

  /**
   * PHASE 3: Chest Pooling & Inventory Management
   * New logic:
   * 1. Deposit ALL items (crops and seeds) to appropriate chests
   * 2. Calculate exact seeds needed = number of empty farmlands
   * 3. Withdraw exactly that amount of seeds
   * 4. Keep 64 carrots for food (in fixed slot)
   */
  async phase3_ManageInventory(cropConfig, emptyFarmlands) {
    console.log('[Phase 3] Managing inventory...');

    const { cropType, seedType } = cropConfig;
    const seedsNeeded = emptyFarmlands.length;
    
    console.log(`[Phase 3] Need ${seedsNeeded} seeds for ${emptyFarmlands.length} empty farmlands`);

    // Step 1: Deposit ALL items to chests
    await this.depositAllItems(cropConfig);

    // Step 2: Withdraw exact seeds needed
    if (seedsNeeded > 0) {
      console.log(`[Phase 3] Withdrawing ${seedsNeeded} ${seedType}...`);
      await this.withdrawSeeds(cropConfig, seedsNeeded);
      
      // Step 3: Verify inventory
      const currentSeeds = this.bot.inventory.items().filter(item => item.name === seedType);
      const currentSeedCount = currentSeeds.reduce((sum, item) => sum + item.count, 0);
      
      console.log(`[Phase 3] ✓ Inventory prepared: ${currentSeedCount}/${seedsNeeded} seeds`);
      
      if (currentSeedCount < seedsNeeded) {
        console.log(`[Phase 3] ⚠ Warning: Not enough seeds in storage (need ${seedsNeeded}, have ${currentSeedCount})`);
      }
    } else {
      console.log('[Phase 3] No replanting needed, inventory cleared');
    }
  }

  /**
   * Ensure bot always has exactly 64 carrots for food
   * If >64: deposit excess, if <64: withdraw more
   */
  async ensureCarrotFood() {
    const carrots = this.bot.inventory.items().filter(item => item.name === 'carrot');
    const carrotCount = carrots.reduce((sum, item) => sum + item.count, 0);
    const targetCarrots = 64;

    // Find carrot storage chests
    const carrotConfig = this.settings.cropConfigs.find(c => c.cropType === 'carrots');
    if (!carrotConfig || !carrotConfig.storageChests) {
      console.log('[Phase 3] No carrot storage configured');
      return;
    }

    // If too many carrots, deposit excess
    if (carrotCount > targetCarrots) {
      const excess = carrotCount - targetCarrots;
      console.log(`[Phase 3] Too many carrots (${carrotCount}), depositing ${excess}...`);
      
      await this.depositCarrotsToStorage(carrots, excess, carrotConfig.storageChests);
      
      const remaining = this.bot.inventory.items()
        .filter(item => item.name === 'carrot')
        .reduce((sum, item) => sum + item.count, 0);
      console.log(`[Phase 3] ✓ Food carrots: ${remaining}/64`);
      return;
    }

    // If exactly 64, all good
    if (carrotCount === targetCarrots) {
      console.log(`[Phase 3] ✓ Food carrots: ${carrotCount}/64`);
      return;
    }

    // If less than 64, withdraw more
    const needed = targetCarrots - carrotCount;
    console.log(`[Phase 3] Withdrawing ${needed} carrots to reach 64...`);

    let remaining = needed;
    for (const chestPos of carrotConfig.storageChests) {
      if (!this.isActive || remaining <= 0) break;

      const chestVec = new Vec3(chestPos.x, chestPos.y, chestPos.z);
      const chest = this.bot.blockAt(chestVec);

      if (!chest || !chest.name.includes('chest')) continue;

      try {
        // Use simpleWalk for chest operations (pathfinder stuck on farmland)
        await this.safeGoToBlock(chest, 3, 10000, false);
        
        // Stop and look at chest
        this.movement.stop();
        this.movement.resetControlStates();
        await this.bot.lookAt(chest.position.offset(0.5, 0.5, 0.5));
        await this.sleep(300);
        
        const chestWindow = await this.bot.openContainer(chest);

        const carrotItems = chestWindow.containerItems().filter(item => item.name === 'carrot');
        
        for (const item of carrotItems) {
          if (remaining <= 0) break;

          const withdrawAmount = Math.min(item.count, remaining);
          await chestWindow.withdraw(item.type, null, withdrawAmount);
          remaining -= withdrawAmount;
          await this.sleep(100);
        }

        chestWindow.close();
        await this.sleep(500);
        
        if (remaining <= 0) {
          const finalCount = this.bot.inventory.items()
            .filter(item => item.name === 'carrot')
            .reduce((sum, item) => sum + item.count, 0);
          console.log(`[Phase 3] ✓ Food carrots ready: ${finalCount}/64`);
          break;
        }
      } catch (error) {
        console.error('[Phase 3] Error with carrot chest:', error.message);
        await this.sleep(1000);
      }
    }
  }

  /**
   * Deposit excess carrots to storage
   */
  async depositCarrotsToStorage(carrotItems, amountToDeposit, chestPositions) {
    let remaining = amountToDeposit;

    for (const chestPos of chestPositions) {
      if (!this.isActive || remaining <= 0) break;

      const chestVec = new Vec3(chestPos.x, chestPos.y, chestPos.z);
      const chest = this.bot.blockAt(chestVec);

      if (!chest || !chest.name.includes('chest')) continue;

      try {
        // Use simpleWalk for chest operations
        await this.safeGoToBlock(chest, 3, 10000, false);
        
        // Stop and look at chest
        this.movement.stop();
        this.movement.resetControlStates();
        await this.bot.lookAt(chest.position.offset(0.5, 0.5, 0.5));
        await this.sleep(300);
        
        const chestWindow = await this.bot.openContainer(chest);

        for (const item of carrotItems) {
          if (remaining <= 0) break;

          const depositAmount = Math.min(item.count, remaining);
          try {
            await chestWindow.deposit(item.type, null, depositAmount);
            remaining -= depositAmount;
            await this.sleep(100);
          } catch (err) {
            break; // Chest full
          }
        }

        chestWindow.close();
        await this.sleep(500);
      } catch (error) {
        console.error('[Phase 3] Error depositing carrots:', error.message);
        await this.sleep(1000);
      }
    }
  }

  /**
   * Deposit misc/unknown items to trash chest
   * NOTE: Hoes are kept - they are handled separately by equipBestFortuneHoe()
   */
  async depositMiscItems() {
    if (!this.settings.miscItemsChest || this.settings.miscItemsChest.length === 0) {
      return;
    }

    // Get all valid crop/seed items
    const validItems = new Set();
    for (const config of this.settings.cropConfigs) {
      validItems.add(config.cropType);
      validItems.add(config.seedType);
    }

    // Add food items to whitelist (don't deposit food)
    const foodTypes = [
      'cooked_beef', 'cooked_porkchop', 'cooked_chicken', 'cooked_mutton',
      'bread', 'baked_potato', 'golden_carrot', 'apple',
      'cooked_salmon', 'cooked_cod'
    ];
    foodTypes.forEach(food => validItems.add(food));

    // Add hoes to whitelist - they are handled separately by equipBestFortuneHoe()
    // which keeps only the best Fortune hoe and deposits inferior ones during Phase 2
    const hoeTypes = [
      'wooden_hoe', 'stone_hoe', 'iron_hoe', 'golden_hoe', 'diamond_hoe', 'netherite_hoe'
    ];
    hoeTypes.forEach(hoe => validItems.add(hoe));

    // Find misc items (not in valid list)
    const miscItems = this.bot.inventory.items().filter(item => !validItems.has(item.name));

    if (miscItems.length === 0) {
      return;
    }

    console.log(`[Phase 3] Found ${miscItems.length} stacks of misc items, depositing...`);
    const itemNames = miscItems.map(i => `${i.count}x ${i.name}`).join(', ');
    console.log(`[Phase 3] Misc items: ${itemNames}`);

    await this.depositItemsToChests(miscItems, this.settings.miscItemsChest, 'misc items');
  }

  /**
   * Deposit ONLY crops and seeds from inventory to appropriate chests
   * For wheat: seeds go to seedStorageChests, crops go to cropStorageChests
   * For other crops: everything goes to storageChests
   * IMPORTANT: Does NOT deposit food items - food stays in inventory
   * If chests are full, auto-sell the remaining items
   */
  async depositAllItems(cropConfig) {
    const { cropType, seedType, seedStorageChests, cropStorageChests, storageChests } = cropConfig;
    
    // ONLY get crops and seeds - ignore food and other items
    const crops = this.bot.inventory.items().filter(item => item.name === cropType);
    const seeds = this.bot.inventory.items().filter(item => item.name === seedType);
    
    const totalSeeds = seeds.reduce((sum, item) => sum + item.count, 0);
    const totalCrops = crops.reduce((sum, item) => sum + item.count, 0);

    console.log(`[Phase 3] Depositing: ${totalCrops} ${cropType}, ${totalSeeds} ${seedType}`);

    let itemsToSell = []; // Track items that couldn't be deposited

    // For wheat: use separate chests
    if (seedStorageChests && cropStorageChests) {
      // Deposit crops to crop chests
      if (totalCrops > 0) {
        const remaining = await this.depositItemsToChests(crops, cropStorageChests, `${cropType} (crops)`);
        if (remaining.length > 0) {
          itemsToSell.push(cropType);
        }
      }
      
      // Deposit seeds to seed chests
      if (totalSeeds > 0) {
        const remaining = await this.depositItemsToChests(seeds, seedStorageChests, `${seedType} (seeds)`);
        if (remaining.length > 0) {
          itemsToSell.push(seedType);
        }
      }
    } 
    // For other crops: use single storage
    else if (storageChests) {
      const allItems = [...crops, ...seeds];
      if (allItems.length > 0) {
        const remaining = await this.depositItemsToChests(allItems, storageChests, 'all items');
        if (remaining.length > 0) {
          // Add both crop and seed types to sell
          const remainingTypes = [...new Set(remaining.map(item => item.name))];
          itemsToSell.push(...remainingTypes);
        }
      }
    }
    
    // If chests are full, auto-sell remaining items
    if (itemsToSell.length > 0) {
      console.log(`[Phase 3] ⚠ Chests full! Auto-selling: ${itemsToSell.join(', ')}`);
      await this.sellItems(itemsToSell);
    }
    
    console.log('[Phase 3] ✓ All items deposited');
  }

  /**
   * Sell items using /sell command
   * @param {string[]} itemTypes - List of item types to sell
   */
  async sellItems(itemTypes) {
    for (const itemType of itemTypes) {
      console.log(`[Sell] Selling ${itemType}...`);
      this.bot.chat(`/sell ${itemType}`);
      await this.sleep(1500); // Wait for server to process
    }
    console.log('[Sell] ✓ Sell commands completed');
  }

  /**
   * Helper: Deposit items to a chest pool
   * @returns {Array} - Items that could not be deposited (chest full)
   */
  async depositItemsToChests(items, chestPositions, label) {
    if (!chestPositions || chestPositions.length === 0) {
      console.log(`[Phase 3] No chests configured for ${label}`);
      return items; // Return all items as "not deposited"
    }

    let itemsRemaining = [...items];

    for (const chestPos of chestPositions) {
      if (!this.isActive || itemsRemaining.length === 0) break;
      
      const chestVec = new Vec3(chestPos.x, chestPos.y, chestPos.z);
      const chest = this.bot.blockAt(chestVec);
      
      if (!chest || !chest.name.includes('chest')) {
        console.log(`[Phase 3] Invalid chest at ${chestPos.x},${chestPos.y},${chestPos.z}`);
        continue;
      }

      try {
        // Move to chest - use simpleWalk (pathfinder gets stuck on farmland)
        await this.safeGoToBlock(chest, 3, 10000, false);
        
        // IMPORTANT: Stop moving and look at chest before opening
        this.movement.stop();
        this.movement.resetControlStates();
        await this.bot.lookAt(chest.position.offset(0.5, 0.5, 0.5));
        await this.sleep(300); // Wait for movement to fully stop
        
        // Open chest
        const chestWindow = await this.bot.openContainer(chest);
        
        // Deposit all items
        const deposited = [];
        for (const item of itemsRemaining) {
          if (!this.isActive) break;
          try {
            await chestWindow.deposit(item.type, null, item.count);
            deposited.push(item);
            await this.sleep(100);
          } catch (err) {
            // Chest full, move to next chest
            break;
          }
        }

        chestWindow.close();
        await this.sleep(500); // Delay between chest operations (fix for windowOpen timeout)
        
        // Remove deposited items from remaining
        itemsRemaining = itemsRemaining.filter(item => !deposited.includes(item));
        
        console.log(`[Phase 3] Deposited to chest at ${chestPos.x},${chestPos.y},${chestPos.z}`);

      } catch (error) {
        console.error(`[Phase 3] Error with chest at ${chestPos.x},${chestPos.y},${chestPos.z}:`, error.message);
        await this.sleep(1000); // Wait before trying next chest
      }
    }

    if (itemsRemaining.length > 0) {
      console.log(`[Phase 3] ⚠ Warning: Could not deposit all ${label}, chests might be full`);
    }
    
    return itemsRemaining; // Return items that couldn't be deposited
  }

  /**
   * Withdraw seeds from chest pool
   */
  async withdrawSeeds(cropConfig, amount) {
    const { seedType, seedStorageChests, storageChests } = cropConfig;
    
    // Use seedStorageChests if available (for wheat), otherwise use storageChests
    const chestPool = seedStorageChests || storageChests;
    
    if (!chestPool || chestPool.length === 0) {
      console.log('[Phase 3] No seed storage chests configured');
      return;
    }

    for (const chestPos of chestPool) {
      if (!this.isActive || amount <= 0) break;

      const chestVec = new Vec3(chestPos.x, chestPos.y, chestPos.z);
      const chest = this.bot.blockAt(chestVec);

      if (!chest || !chest.name.includes('chest')) continue;

      try {
        // Use simpleWalk for chest operations (pathfinder stuck on farmland)
        await this.safeGoToBlock(chest, 3, 10000, false);
        
        // IMPORTANT: Stop moving and look at chest before opening
        this.movement.stop();
        this.movement.resetControlStates();
        await this.bot.lookAt(chest.position.offset(0.5, 0.5, 0.5));
        await this.sleep(300);
        
        const chestWindow = await this.bot.openContainer(chest);

        // Find seed items in chest
        const seedItems = chestWindow.containerItems().filter(item => item.name === seedType);

        for (const item of seedItems) {
          if (amount <= 0) break;

          const withdrawAmount = Math.min(item.count, amount);
          await chestWindow.withdraw(item.type, null, withdrawAmount);
          amount -= withdrawAmount;
          await this.sleep(100);
        }

        chestWindow.close();
        await this.sleep(500); // Delay between chest operations
      } catch (error) {
        console.error(`[Phase 3] Error withdrawing from chest:`, error.message);
        await this.sleep(1000);
      }
    }
  }

  /**
   * PHASE 4: Gap-Filling Replanting
   * After replanting, verify inventory is empty and deposit any remaining items
   */
  async phase4_Replant(field, emptyFarmlands, cropConfig) {
    console.log(`[Phase 4] Replanting ${emptyFarmlands.length} empty farmlands...`);

    const { seedType } = cropConfig;
    let plantedCount = 0;
    let skipCount = 0;

    for (const farmlandPos of emptyFarmlands) {
      if (!this.isActive) break;

      // Check if we have seeds
      const seeds = this.bot.inventory.items().find(item => item.name === seedType);
      if (!seeds) {
        console.log('[Phase 4] ⚠ Out of seeds, stopping replant');
        break;
      }

      try {
        // Get farmland block below the empty position
        const farmlandBlock = this.bot.blockAt(farmlandPos.offset(0, -1, 0));
        
        if (!farmlandBlock || farmlandBlock.name !== 'farmland') {
          continue;
        }

        // Check if already close enough (within 4 blocks)
        const distance = this.bot.entity.position.distanceTo(farmlandPos);
        if (distance > 4) {
          // Move near the farmland with longer timeout
          await this.safeGoNear(farmlandPos.x, farmlandPos.y, farmlandPos.z, 3, 10000);
        }

        // Look at the farmland
        await this.bot.lookAt(farmlandPos);
        await this.sleep(100);

        // Equip seeds
        await this.bot.equip(seeds, 'hand');

        // Plant on top of farmland
        await this.bot.placeBlock(farmlandBlock, new Vec3(0, 1, 0));
        plantedCount++;
        
        await this.sleep(150);

      } catch (error) {
        skipCount++;
        // Only log if not too many skips to avoid spam
        if (skipCount <= 5) {
          console.log(`[Phase 4] Skipping block at ${farmlandPos.x},${farmlandPos.y},${farmlandPos.z}`);
        } else if (skipCount === 6) {
          console.log(`[Phase 4] Too many skips, suppressing further messages...`);
        }
      }
    }

    if (skipCount > 0) {
      console.log(`[Phase 4] Skipped ${skipCount} blocks due to errors`);
    }

    console.log(`[Phase 4] Planted ${plantedCount}/${emptyFarmlands.length} crops`);

    // POST-REPLANT VERIFICATION: Check if inventory still has items
    await this.sleep(500);
    
    const remainingItems = this.bot.inventory.items().filter(item => 
      item.name === cropConfig.cropType || item.name === cropConfig.seedType
    );
    
    if (remainingItems.length > 0) {
      const itemCounts = remainingItems.map(item => `${item.count}x ${item.name}`).join(', ');
      console.log(`[Phase 4] ⚠ Warning: Inventory not empty after replanting: ${itemCounts}`);
      console.log('[Phase 4] Depositing remaining items to chests...');
      
      await this.depositAllItems(cropConfig);
      
      console.log('[Phase 4] ✓ Inventory cleared');
    } else {
      console.log('[Phase 4] ✓ Inventory clean (no crops/seeds remaining)');
    }
  }

  /**
   * Move to next field
   */
  nextField() {
    const currentConfig = this.settings.cropConfigs[this.currentConfigIndex];
    this.currentFieldIndex++;
    
    if (this.currentFieldIndex >= currentConfig.fields.length) {
      this.currentFieldIndex = 0;
      this.nextConfig();
    }
  }

  /**
   * Move to next crop config
   */
  nextConfig() {
    this.currentConfigIndex++;
    if (this.currentConfigIndex >= this.settings.cropConfigs.length) {
      this.currentConfigIndex = 0;
    }
  }

  /**
   * Get farming status
   */
  getStatus() {
    const currentConfig = this.settings?.cropConfigs[this.currentConfigIndex];
    const currentField = currentConfig?.fields[this.currentFieldIndex];

    return {
      active: this.isActive,
      currentCrop: currentConfig?.cropType || 'N/A',
      currentField: currentField?.id || 'N/A',
      totalConfigs: this.settings?.cropConfigs.length || 0
    };
  }

  /**
   * Safe movement to block with timeout and stuck recovery
   * Uses simple walk for farming areas (farmland causes pathfinder stuck)
   * Uses pathfinder for chest operations (more reliable for longer distances)
   * @param {Block} block - Target block
   * @param {number} range - Distance to stop from block
   * @param {number} timeout - Max time to wait (ms)
   * @param {boolean} usePathfinder - Use pathfinder instead of simple walk
   */
  async safeGoToBlock(block, range = 1, timeout = 8000, usePathfinder = false) {
    // Reset control states first to prevent stuck
    this.movement.resetControlStates();
    
    const botPos = this.bot.entity.position;
    const targetPos = block.position;
    const distance = botPos.distanceTo(targetPos);
    
    console.log(`[Movement] safeGoToBlock: from (${botPos.x.toFixed(1)},${botPos.y.toFixed(1)},${botPos.z.toFixed(1)}) to (${targetPos.x},${targetPos.y},${targetPos.z}), distance=${distance.toFixed(1)}, usePathfinder=${usePathfinder}`);
    
    if (usePathfinder) {
      // Use pathfinder for chest operations
      return new Promise(async (resolve, reject) => {
        const timeoutId = setTimeout(() => {
          console.log(`[Movement] TIMEOUT: pathfinder did not reach target in ${timeout}ms`);
          this.movement.stop();
          this.movement.resetControlStates();
          reject(new Error('Movement timeout'));
        }, timeout);

        try {
          await this.movement.goToBlock(block, range);
          console.log(`[Movement] Pathfinder reached target`);
          clearTimeout(timeoutId);
          resolve();
        } catch (err) {
          console.log(`[Movement] Pathfinder error: ${err.message}`);
          clearTimeout(timeoutId);
          reject(err);
        }
      });
    } else {
      // Use simple walk for farming (avoids pathfinder stuck on farmland)
      const success = await this.movement.simpleWalkToBlock(block, range, timeout);
      if (!success) {
        console.log(`[Movement] simpleWalk failed to reach target`);
        throw new Error('Movement timeout');
      }
      console.log(`[Movement] simpleWalk reached target`);
    }
  }

  /**
   * Safe movement to position with timeout and stuck recovery
   * Uses simple walk to avoid pathfinder stuck issues on farmland
   * @param {number} x - X coordinate
   * @param {number} y - Y coordinate
   * @param {number} z - Z coordinate
   * @param {number} range - Distance to stop
   * @param {number} timeout - Max time to wait (ms)
   * @param {boolean} usePathfinder - Use pathfinder instead of simple walk
   */
  async safeGoNear(x, y, z, range = 1, timeout = 5000, usePathfinder = false) {
    // Reset control states first
    this.movement.resetControlStates();
    
    if (usePathfinder) {
      return new Promise(async (resolve, reject) => {
        const timeoutId = setTimeout(() => {
          this.movement.stop();
          this.movement.resetControlStates();
          reject(new Error('Movement timeout'));
        }, timeout);

        try {
          await this.movement.goNear(x, y, z, range);
          clearTimeout(timeoutId);
          resolve();
        } catch (err) {
          clearTimeout(timeoutId);
          reject(err);
        }
      });
    } else {
      // Use simple walk
      const success = await this.movement.simpleWalkTo(x, y, z, range, timeout);
      if (!success) {
        throw new Error('Movement timeout');
      }
    }
  }

  /**
   * Find and equip the preferred hoe from settings
   * If preferredHoe is set in settings, use that specific hoe type
   * Otherwise fallback to Fortune-based selection
   * All other hoes are deposited to misc chest
   */
  async equipBestFortuneHoe() {
    const hoeTypes = ['netherite_hoe', 'diamond_hoe', 'golden_hoe', 'iron_hoe', 'stone_hoe', 'wooden_hoe'];
    
    // Find all hoes in inventory
    const hoes = this.bot.inventory.items().filter(item => hoeTypes.includes(item.name));
    
    if (hoes.length === 0) {
      console.log('[Phase 2] No hoe found in inventory');
      return;
    }

    let bestHoe = null;
    
    // Check if preferred hoe is set in settings
    const preferredHoeType = this.settings.preferredHoe;
    
    if (preferredHoeType) {
      // Find the preferred hoe type
      bestHoe = hoes.find(hoe => hoe.name === preferredHoeType);
      
      if (bestHoe) {
        console.log(`[Phase 2] Found preferred hoe: ${preferredHoeType}`);
      } else {
        console.log(`[Phase 2] ⚠ Preferred hoe "${preferredHoeType}" not found in inventory`);
        // Fallback: use any hoe available
        bestHoe = hoes[0];
        console.log(`[Phase 2] Using fallback: ${bestHoe.name}`);
      }
    } else {
      // No preferred hoe set - use Fortune-based selection (old logic)
      let bestFortuneLevel = -1;

      for (const hoe of hoes) {
        const fortuneLevel = this.getEnchantmentLevel(hoe, 'fortune');
        
        // Log hoe info for debugging
        const enchantStr = hoe.nbt ? this.getEnchantmentsString(hoe) : 'no enchants';
        console.log(`[Phase 2] Found ${hoe.name}: Fortune ${fortuneLevel} (${enchantStr})`);
        
        if (fortuneLevel > bestFortuneLevel) {
          bestFortuneLevel = fortuneLevel;
          bestHoe = hoe;
        }
      }
    }

    if (bestHoe) {
      try {
        await this.bot.equip(bestHoe, 'hand');
        console.log(`[Phase 2] ✓ Equipped ${bestHoe.name}`);
        
        // Deposit all other hoes to misc items chest
        const otherHoes = hoes.filter(h => h !== bestHoe);
        if (otherHoes.length > 0 && this.settings.miscItemsChest && this.settings.miscItemsChest.length > 0) {
          const hoeNames = otherHoes.map(h => h.name).join(', ');
          console.log(`[Phase 2] Depositing ${otherHoes.length} other hoe(s): ${hoeNames}`);
          await this.depositItemsToChests(otherHoes, this.settings.miscItemsChest, 'other hoes');
        }
      } catch (err) {
        console.error('[Phase 2] Failed to equip hoe:', err.message);
      }
    }
  }

  /**
   * Get enchantment level from an item
   * Handles both vanilla and custom server enchantment formats
   * @param {Item} item - The item to check
   * @param {string} enchantName - Enchantment name (e.g., 'fortune', 'silk_touch')
   * @returns {number} - Enchantment level (0 if not found)
   */
  getEnchantmentLevel(item, enchantName) {
    if (!item.nbt) return 0;

    try {
      // NBT structure varies by Minecraft version
      // Try different paths to find enchantments
      
      let enchantments = null;
      
      // Path 1: Modern format (1.13+) - item.nbt.value.Enchantments
      if (item.nbt.value && item.nbt.value.Enchantments) {
        enchantments = item.nbt.value.Enchantments.value?.value || item.nbt.value.Enchantments.value;
      }
      
      // Path 2: Legacy format - item.nbt.value.ench
      if (!enchantments && item.nbt.value && item.nbt.value.ench) {
        enchantments = item.nbt.value.ench.value?.value || item.nbt.value.ench.value;
      }
      
      // Path 3: Stored enchantments (books)
      if (!enchantments && item.nbt.value && item.nbt.value.StoredEnchantments) {
        enchantments = item.nbt.value.StoredEnchantments.value?.value || item.nbt.value.StoredEnchantments.value;
      }

      if (!enchantments || !Array.isArray(enchantments)) {
        return 0;
      }

      // Search for the enchantment
      for (const ench of enchantments) {
        // Get enchantment ID/name
        let enchId = null;
        if (ench.id) {
          enchId = ench.id.value !== undefined ? ench.id.value : ench.id;
        }
        
        // Check if it matches fortune (by name or ID)
        // Fortune ID is typically 35 in older versions, or "minecraft:fortune" in newer
        const isFortuneById = enchId === 35 || enchId === 'minecraft:fortune' || enchId === 'fortune';
        const isFortuneByName = typeof enchId === 'string' && enchId.toLowerCase().includes(enchantName);
        
        if (isFortuneById || isFortuneByName) {
          // Get level
          let level = 0;
          if (ench.lvl) {
            level = ench.lvl.value !== undefined ? ench.lvl.value : ench.lvl;
          }
          return level;
        }
      }
      
      return 0;
    } catch (err) {
      console.error('[Enchant] Error reading enchantment:', err.message);
      return 0;
    }
  }

  /**
   * Get a string representation of all enchantments on an item (for debugging)
   */
  getEnchantmentsString(item) {
    if (!item.nbt) return 'none';

    try {
      let enchantments = null;
      
      if (item.nbt.value && item.nbt.value.Enchantments) {
        enchantments = item.nbt.value.Enchantments.value?.value || item.nbt.value.Enchantments.value;
      }
      if (!enchantments && item.nbt.value && item.nbt.value.ench) {
        enchantments = item.nbt.value.ench.value?.value || item.nbt.value.ench.value;
      }

      if (!enchantments || !Array.isArray(enchantments)) {
        return 'none';
      }

      return enchantments.map(e => {
        const id = e.id?.value || e.id || 'unknown';
        const lvl = e.lvl?.value || e.lvl || 0;
        return `${id}:${lvl}`;
      }).join(', ');
    } catch (err) {
      return 'error';
    }
  }

  /**
   * Utility sleep function
   */
  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
