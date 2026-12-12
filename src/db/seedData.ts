import { hashPassword } from '../lib/sessionToken.ts';
import type { DietPreference } from '../lib/mealRules.ts';

export const INITIAL_ADMIN_EMAIL = 'skarnoolraghavendra@gmail.com';
export const DEMO_ADMIN_EMAIL = 'admin@thalicount.in';
export const DEMO_OWNER_EMAIL = 'owner@saffronpg.in';

export function getSeedPasswords() {
  return {
    admin: hashPassword(process.env['DEMO_ADMIN_PASSWORD'] || 'Admin@2026'),
    owner: hashPassword(process.env['DEMO_OWNER_PASSWORD'] || 'Owner@2026'),
    renter: hashPassword(process.env['DEMO_RENTER_PASSWORD'] || 'Renter@2026'),
  };
}

export const SEED_MENU: Array<{
  dayOfWeek: number;
  mealType: 'breakfast' | 'lunch' | 'dinner';
  dishes: string[];
}> = [
  // Sunday (0)
  { dayOfWeek: 0, mealType: 'breakfast', dishes: ['Masala Dosa', 'Coconut Chutney', 'Sambar', 'Filter Coffee'] },
  { dayOfWeek: 0, mealType: 'lunch', dishes: ['Veg Dum Biryani', 'Boondi Raita', 'Mirchi Ka Salan', 'Gulab Jamun'] },
  { dayOfWeek: 0, mealType: 'dinner', dishes: ['Phulka', 'Paneer Butter Masala', 'Jeera Rice', 'Dal Tadka'] },
  // Monday (1)
  { dayOfWeek: 1, mealType: 'breakfast', dishes: ['Idli & Medu Vada', 'Sambar', 'Peanut Chutney', 'Tea'] },
  { dayOfWeek: 1, mealType: 'lunch', dishes: ['Steamed Rice', 'Chapati', 'Rajma Masala', 'Aloo Gobi', 'Curd'] },
  { dayOfWeek: 1, mealType: 'dinner', dishes: ['Chapati', 'Dal Fry', 'Bhindi Do Pyaza', 'Steamed Rice'] },
  // Tuesday (2)
  { dayOfWeek: 2, mealType: 'breakfast', dishes: ['Kanda Poha', 'Upma', 'Boiled Sprouts', 'Tea'] },
  { dayOfWeek: 2, mealType: 'lunch', dishes: ['Chapati', 'Sambar Rice', 'Cabbage Poriyal', 'Rasam', 'Buttermilk'] },
  { dayOfWeek: 2, mealType: 'dinner', dishes: ['Poori', 'Chana Masala', 'Lemon Rice', 'Onion Salad'] },
  // Wednesday (3)
  { dayOfWeek: 3, mealType: 'breakfast', dishes: ['Aloo Paratha', 'Curd', 'Mango Pickle', 'Masala Chai'] },
  { dayOfWeek: 3, mealType: 'lunch', dishes: ['Steamed Rice', 'Chapati', 'Dal Palak', 'Mix Veg Kadai', 'Papad'] },
  { dayOfWeek: 3, mealType: 'dinner', dishes: ['Chapati', 'Egg Curry / Matar Paneer', 'Ghee Rice', 'Tomato Rasam'] },
  // Thursday (4)
  { dayOfWeek: 4, mealType: 'breakfast', dishes: ['Rava Idli', 'Vegetable Sagu', 'Coconut Chutney', 'Coffee'] },
  { dayOfWeek: 4, mealType: 'lunch', dishes: ['Chapati', 'Steamed Rice', 'Kadhi Pakora', 'Jeera Aloo', 'Curd'] },
  { dayOfWeek: 4, mealType: 'dinner', dishes: ['Chapati', 'Dal Makhani', 'Veg Pulao', 'Cucumber Raita'] },
  // Friday (5)
  { dayOfWeek: 5, mealType: 'breakfast', dishes: ['Set Dosa', 'Veg Kurma', 'Tomato Chutney', 'Filter Coffee'] },
  { dayOfWeek: 5, mealType: 'lunch', dishes: ['Steamed Rice', 'Chapati', 'Chole', 'Beans Thoran', 'Buttermilk'] },
  { dayOfWeek: 5, mealType: 'dinner', dishes: ['Chapati', 'Malai Kofta', 'Steamed Rice', 'Moong Dal'] },
  // Saturday (6)
  { dayOfWeek: 6, mealType: 'breakfast', dishes: ['Pongal & Vada', 'Gotsu', 'Coconut Chutney', 'Tea'] },
  { dayOfWeek: 6, mealType: 'lunch', dishes: ['Bisi Bele Bath', 'Kara Boondi', 'Curd Rice', 'Pickle'] },
  { dayOfWeek: 6, mealType: 'dinner', dishes: ['Chapati', 'Veg Fried Rice', 'Gobi Manchurian', 'Dal Tadka'] },
];

export const SEED_RENTERS: Array<{
  name: string;
  phone: string;
  email: string;
  building: string;
  room: string;
  dietPreference: DietPreference;
}> = [
  { name: 'Arjun Menon', phone: '+91 99001 10001', email: 'arjun.menon@example.in', building: 'Building A', room: 'A-101', dietPreference: 'veg' },
  { name: 'Priya Nair', phone: '+91 99001 10002', email: 'priya.nair@example.in', building: 'Building A', room: 'A-102', dietPreference: 'eggetarian' },
  { name: 'Rohan Kulkarni', phone: '+91 99001 10003', email: 'rohan.kulkarni@example.in', building: 'Building A', room: 'A-201', dietPreference: 'non_veg' },
  { name: 'Ananya Iyer', phone: '+91 99001 10004', email: 'ananya.iyer@example.in', building: 'Building A', room: 'A-204', dietPreference: 'veg' },
  { name: 'Vikram Reddy', phone: '+91 99001 10005', email: 'vikram.reddy@example.in', building: 'Building A', room: 'A-301', dietPreference: 'non_veg' },
  { name: 'Sneha Deshmukh', phone: '+91 99001 10006', email: 'sneha.deshmukh@example.in', building: 'Building A', room: 'A-302', dietPreference: 'jain' },
  { name: 'Karthik Sharma', phone: '+91 99001 10007', email: 'karthik.sharma@example.in', building: 'Building B', room: 'B-101', dietPreference: 'veg' },
  { name: 'Meera Joshi', phone: '+91 99001 10008', email: 'meera.joshi@example.in', building: 'Building B', room: 'B-104', dietPreference: 'veg' },
  { name: 'Aditya Verma', phone: '+91 99001 10009', email: 'aditya.verma@example.in', building: 'Building B', room: 'B-202', dietPreference: 'eggetarian' },
  { name: 'Divya Krishnan', phone: '+91 99001 10010', email: 'divya.krishnan@example.in', building: 'Building B', room: 'B-205', dietPreference: 'veg' },
];

export const SEED_NOTICES: Array<{
  title: string;
  message: string;
  category: 'special' | 'cutoff' | 'maintenance' | 'general';
  pinned: boolean;
}> = [
  {
    title: 'Sunday Special: Hyderabadi Veg Dum Biryani',
    message: 'Served with Boondi Raita & Gulab Jamun from 12:45 PM – 2:30 PM. Opt in before 8 AM Sunday if you usually skip lunch!',
    category: 'special',
    pinned: true,
  },
  {
    title: '9:00 PM Breakfast Cut-off Reminder',
    message: 'Please confirm your breakfast skip or single-day opt-in before 9:00 PM IST so the kitchen prepares fresh batter accurately.',
    category: 'cutoff',
    pinned: false,
  },
];
