# Minecraft Bot - Mineflayer

Bot Minecraft tiên tiến sử dụng framework Mineflayer với tích hợp Discord.

## Tính năng

- ✅ **Auto-login**: Tự động đăng nhập khi spawn
- 🚶 **Pathfinding**: Di chuyển thông minh với A* pathfinding (mineflayer-pathfinder)
- 🌾 **Farming**: Tự động thu hoạch và trồng lại cây trồng (wheat, carrots, potatoes)
- 🍖 **Auto-Eat**: Tự động ăn khi thanh đói xuống 50% (lấy từ rương đồ ăn)
- 💬 **Discord Integration**: Điều khiển bot qua Discord commands
- 🔒 **Privacy**: Chat chỉ được log vào console, không echo lại server (trừ lệnh !say)
- 📦 **Smart Inventory**: Quản lý kho thông minh với chính xác số lượng hạt giống cần thiết

## Cài đặt

1. Clone repository và cài đặt dependencies:

```bash
npm install
```

2. Tạo file `.env` từ `.env.example`:

```bash
cp .env.example .env
```

3. Cấu hình file `.env`:

```env
# Minecraft Server
MC_HOST=localhost
MC_PORT=25565
MC_USERNAME=MyBot
MC_PASSWORD=your_password_here
MC_VERSION=1.20.1

# Discord Bot
DISCORD_TOKEN=your_discord_bot_token_here
DISCORD_CHANNEL_ID=your_channel_id_here

# Bot Settings
AUTO_LOGIN=true
FARMING_ENABLED=false
```

## Sử dụng

Chạy bot:

```bash
npm start
```

Hoặc chế độ development (auto-restart):

```bash
npm run dev
```

## Discord Commands

- `!say <message>` - Bot nói trong game
- `!status` - Hiển thị trạng thái bot (health, food, farming, auto-eat)
- `!inv` - Xem túi đồ của bot
- `!farm start` - Bắt đầu farming tự động
- `!farm stop` - Dừng farming
- `!goto <x> <y> <z>` - Di chuyển đến tọa độ
- `!follow <player>` - Theo dõi người chơi
- `!stop` - Dừng di chuyển
- `!help` - Hiển thị trợ giúp

## Cấu trúc dự án

```
botMC/
├── index.js                 # Entry point
├── package.json            # Dependencies
├── .env                    # Environment variables (git-ignored)
├── .env.example           # Environment template
├── settings.json          # Farming & food storage config
└── src/
    ├── config.js          # Configuration loader
    ├── bot.js             # Main bot class
    ├── movement.js        # Pathfinding & movement
    ├── farming.js         # Farming logic
    ├── food.js            # Auto-eat logic
    └── discord.js         # Discord integration
```

## Modules

### MinecraftBot (bot.js)
- Khởi tạo Mineflayer bot
- Load pathfinder plugin
- Xử lý events (spawn, death, chat, etc.)
- Auto-login functionality

### MovementController (movement.js)
- A* Pathfinding với mineflayer-pathfinder
- Hỗ trợ sprint, jump, parkour
- Các chức năng: goToPosition, goNear, followPlayer, stop

### FarmingController (farming.js)
**Chu trình 4 Giai đoạn:**

1. **Phase 1 - Maturity Verification**: Quét ruộng, chỉ thu hoạch khi 100% cây chín (age=7)
2. **Phase 2 - Harvest & Collect**: 
   - Thu hoạch tất cả cây chín
   - Nhặt items rơi (auto-pickup)
   - Xử lý túi đầy: Tự động quay về cất đồ rồi nhặt tiếp
3. **Phase 3 - Inventory Management**:
   - Cất TẤT CẢ items vào rương tương ứng
   - Wheat: Riêng rương hạt giống (`seedStorageChests`) và rương lúa (`cropStorageChests`)
   - Carrots/Potatoes: Chung rương (`storageChests`)
   - Rút ra CHÍNH XÁC số hạt = số ô ruộng trống
4. **Phase 4 - Replanting**:
   - Trồng lại tất cả ô trống
   - Kiểm tra túi sau khi trồng xong
   - Đảm bảo túi TRỐNG hoàn toàn (không còn nông sản/hạt giống)

**Đặc điểm:**
- Hỗ trợ: wheat, carrots, potatoes
- Quản lý kho chính xác: Không dư thừa hạt giống
- Tự động xử lý túi đầy khi nhặt items
- Lock mechanism: Tránh chạy nhiều chu trình cùng lúc

### FoodController (food.js)
**Chức năng tự động ăn:**
- Theo dõi thanh đói mỗi 5 giây
- Ăn tự động khi đói ≤ 50% (10/20)
- Lấy đồ ăn từ `foodStorageChests` khi hết
- Hỗ trợ nhiều loại thức ăn (beef, porkchop, bread, carrot, potato, etc.)
- Ưu tiên thức ăn tốt nhất trước

### DiscordBot (discord.js)
- Tích hợp Discord.js
- Command handler
- Điều khiển bot từ xa
- Chat privacy (chỉ !say mới gửi chat)

## Lưu ý kỹ thuật

- **Event-driven**: Tất cả logic đều bất đồng bộ và dựa trên events
- **Modular**: Mỗi chức năng trong module riêng biệt
- **Privacy**: Chat từ server chỉ log vào console, không echo back
- **Official APIs**: Chỉ sử dụng APIs chính thức từ PrismarineJS
- **Error handling**: Xử lý lỗi đầy đủ cho mọi async operations

## Yêu cầu

- Node.js 18+
- Minecraft server 1.20.1 (có thể điều chỉnh version trong .env)
- Discord bot token (optional, để điều khiển từ xa)

## License

MIT
