import dotenv from 'dotenv';

dotenv.config();

export const config = {
  minecraft: {
    host: process.env.MC_HOST || 'localhost',
    port: parseInt(process.env.MC_PORT) || 25565,
    username: process.env.MC_USERNAME || 'Bot',
    password: process.env.MC_PASSWORD,
    version: process.env.MC_VERSION || '1.20.1',
    autoLogin: process.env.AUTO_LOGIN === 'true'
  },
  discord: {
    token: process.env.DISCORD_TOKEN,
    channelId: process.env.DISCORD_CHANNEL_ID
  },
  farming: {
    enabled: process.env.FARMING_ENABLED === 'true',
    crops: ['wheat', 'carrots', 'potatoes', 'beetroots'],
    scanRadius: 50
  }
};
