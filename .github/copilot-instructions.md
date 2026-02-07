# Ultimate Mineflayer Farm Manager - Technical Specification

## 1. Core Principles & Security
- **Strict Documentation**: Adhere ONLY to the official [PrismarineJS/mineflayer](https://github.com/PrismarineJS/mineflayer) documentation. Do not use deprecated methods or non-existent API calls.
- **Async Workflow**: All movement, world interaction, and inventory/chest operations MUST be handled using `async/await`.
- **Security**: **NEVER** hardcode passwords or sensitive tokens. Access the Minecraft server password exclusively via `process.env.BOT_PASSWORD`.
- **Authentication**: Upon the `spawn` event, the bot must immediately execute `bot.chat('/login ' + process.env.BOT_PASSWORD)` to authenticate.
- **Privacy & Communication**: 
    - Intercept the `chat` event for all incoming messages.
    - Log all messages to the system `console.log` only.
    - **STRICT RULE**: Never use `bot.chat()` to send messages to the server unless explicitly triggered by a Discord command (e.g., `!say`).

## 2. Data & Configuration Structure
- **Source**: Load operational parameters from a `settings.json` file.
- **Mapping**: Support a `cropConfigs` array. Each entry must define:
    - `cropType` and `seedType`.
    - `fields`: A list of objects containing `pos1` and `pos2` (diagonal corners of the farming zone).
    - **Wheat Configuration**: Must have separate `seedStorageChests` and `cropStorageChests` to keep seeds and harvested wheat in different locations.
    - **Other Crops**: Use single `storageChests` array for both crops and seeds.

## 3. Advanced Farming & Logistics Logic
Execute the following lifecycle for each `cropConfig` and each associated `field`:

### Phase 1: Total Maturity Verification
- Scan all blocks within the `pos1` to `pos2` bounding box.
- **Trigger**: Start the harvesting loop **ONLY** if 100% of the currently planted crops in that field are at maximum growth stage (e.g., `age: 7` for wheat).
- Ignore empty `farmland` blocks during this maturity check but keep track of their coordinates for Phase 4.

### Phase 2: Systematic Harvest & Whitelist Looting
- Pathfind to each mature crop and harvest using `bot.dig(block)`.
- **Looting**: After clearing a field, scan for item entities within the field boundaries.
- **Whitelist**: Only pick up items matching the current `cropType` or `seedType`. Ignore any other dropped items or trash.
- **Inventory Full Handling**: 
    - Monitor inventory space during collection.
    - If inventory is nearly full (less than 4 empty slots), pause collection.
    - Return to chests and deposit all items.
    - Resume item collection until no items remain.

### Phase 3: Chest Pooling & Inventory Management
- **New Logic - Deposit First, Then Withdraw Exact Seeds**:
    1. **Deposit ALL items** from inventory to appropriate chests:
        - **Wheat**: Seeds go to `seedStorageChests`, crops go to `cropStorageChests`.
        - **Other crops**: Everything goes to `storageChests`.
    2. **Calculate exact seeds needed**: Count = number of empty farmland blocks found in Phase 2.
    3. **Withdraw exactly that amount** of seeds from seed storage chests.
    4. **Verify inventory** contains only the exact seeds needed for replanting.
- **No excess seeds**: Bot must never keep more seeds than needed. Always deposit everything first, then withdraw exact amount.

### Phase 4: Gap-Filling Replanting
- Identify all empty `farmland` blocks within the field boundaries.
- Replant using the seeds in the inventory.
- If seeds/chests are empty before the field is full, move to the next task. The bot MUST prioritize filling these empty farmland gaps in the next harvest cycle when more seeds are collected.
- **Post-Replant Verification**:
    - After planting is complete, check inventory for any remaining crop items or seeds.
    - If any items remain, deposit them immediately to chests.
    - **GUARANTEE**: Inventory must be 100% clear of all crop-related items after Phase 4.

## 4. Communication & Movement
- **Pathfinder**: Use `mineflayer-pathfinder` with `GoalBlock` or `GoalFollow`. Optimize pathing to minimize CPU usage.
- **Discord Control**: Implement a bridge using `discord.js`. 
    - Commands: `!farm start`, `!farm stop`, `!farm status`.
    - `!farm status` should report the current field ID, crop type, and current seed count.