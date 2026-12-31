import { createContext, useContext } from 'react';

const evening = {
  dark: true,
  bg: '#0f2c33', surf: '#17393f', raise: '#22494f', ink: '#eef4f1', mut: '#abc2c0', line: '#2f575d',
  acc: '#ffc48a', accInk: '#33200f', bubble: '#28565d', good: '#9fd8c4', bad: '#ffb3a3', veil: 'rgba(3,14,17,0.55)',
  sky: '#17424a', far: '#1b4d54', near: '#0b2329', wall: '#2a5f66', side: '#1f4c53', roof: '#081c21', star: '#cfe3df',
  lit: '#ffc879', unlit: '#0b2329',
};
const daylight = {
  dark: false,
  bg: '#f5f8f6', surf: '#ffffff', raise: '#e4edea', ink: '#12343b', mut: '#4b686b', line: '#d0dcd9',
  acc: '#ffb673', accInk: '#33200f', bubble: '#d6e6e3', good: '#1c6b57', bad: '#a5301c', veil: 'rgba(3,14,17,0.55)',
  sky: '#bfe0de', far: '#9ccac7', near: '#f5f8f6', wall: '#fdf6ec', side: '#e6d9c8', roof: '#1d4a52', star: 'none',
  lit: '#ffc879', unlit: '#6d9496',
};

// look is 'auto', 'evening' or 'daylight'; system is what the iPhone is set to.
export const pickTheme = (look, system) => (look === 'evening' || (look !== 'daylight' && system !== 'light') ? evening : daylight);

export const HEAD = 'Gabarito_600SemiBold';
export const Theme = createContext(evening);
export const useTheme = () => useContext(Theme);
