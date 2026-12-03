'use strict';

/*
 * Sen Tracker — categories
 * ========================
 * The user's own spending categories: the colours and icons to choose from,
 * how the list is stored (encrypted, like expenses), and the Categories and
 * category editor pop-ups. Loaded after app.js, whose helpers it uses.
 */

// The 15 colours. bar: charts and dots. lightBg/lightIcon: the tile in light
// mode. darkBg: the tile in dark mode (with lightBg as its icon colour).
// tick: the colour of the tick on the swatch.
const CAT_PALETTE = [
  { name: 'Orange', bar: '#ff8a3d', lightBg: '#ffe1cf', lightIcon: '#9a3a00', darkBg: '#c2692e', tick: '#26282c' },
  { name: 'Blue', bar: '#2f95dc', lightBg: '#d6ecfb', lightIcon: '#0b5a8a', darkBg: '#2b89ca', tick: '#ffffff' },
  { name: 'Violet', bar: '#6c5ce7', lightBg: '#e6e0ff', lightIcon: '#4b3aa0', darkBg: '#6c5ce7', tick: '#ffffff' },
  { name: 'Pink', bar: '#f0509a', lightBg: '#ffdcec', lightIcon: '#9a1a5c', darkBg: '#d8488b', tick: '#ffffff' },
  { name: 'Green', bar: '#2fb164', lightBg: '#dcf5e4', lightIcon: '#17602f', darkBg: '#289856', tick: '#26282c' },
  { name: 'Yellow', bar: '#f2b705', lightBg: '#fff1bf', lightIcon: '#7a5600', darkBg: '#a98004', tick: '#26282c' },
  { name: 'Grey', bar: '#8d919d', lightBg: '#e9eaef', lightIcon: '#3d404a', darkBg: '#7f828d', tick: '#ffffff' },
  { name: 'Teal', bar: '#14b8a6', lightBg: '#d5f2ef', lightIcon: '#0c6e64', darkBg: '#109385', tick: '#26282c' },
  { name: 'Indigo', bar: '#4f6bed', lightBg: '#dfe4fc', lightIcon: '#3f56be', darkBg: '#4f6bed', tick: '#ffffff' },
  { name: 'Coral', bar: '#ff6b5b', lightBg: '#ffe4e1', lightIcon: '#a3443a', darkBg: '#d65a4c', tick: '#26282c' },
  { name: 'Lime', bar: '#7cc23a', lightBg: '#e7f4dc', lightIcon: '#487122', darkBg: '#5e932c', tick: '#26282c' },
  { name: 'Brown', bar: '#a8744f', lightBg: '#efe6df', lightIcon: '#80583c', darkBg: '#a8744f', tick: '#ffffff' },
  { name: 'Cyan', bar: '#16a8d8', lightBg: '#d5eff8', lightIcon: '#0e6886', darkBg: '#128db5', tick: '#26282c' },
  { name: 'Slate', bar: '#5f6b7a', lightBg: '#e2e4e7', lightIcon: '#56606e', darkBg: '#5f6b7a', tick: '#ffffff' },
  { name: 'Plum', bar: '#a24bc9', lightBg: '#eedff5', lightIcon: '#853ea5', darkBg: '#a24bc9', tick: '#ffffff' },
];

// Icon library: Lucide (lucide.dev, lucide-static 0.460.0, ISC licence; see
// README.md). 24 grid, 2px round lines, like the app's own icons. Each is
// {key (the Lucide file name), name, group, tags (for search), d (outline)}.
const CAT_ICONS = [
  { key: 'coffee', name: 'Coffee', group: 'Food & Drink', tags: 'coffee drink cup mug tea cafe hot beverage', d: 'M10 2v2M14 2v2M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1M6 2v2' },
  { key: 'utensils', name: 'Utensils', group: 'Food & Drink', tags: 'utensils fork knife cutlery flatware tableware silverware food restaurant', d: 'M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7' },
  { key: 'pizza', name: 'Pizza', group: 'Food & Drink', tags: 'pizza pie quiche food', d: 'm12 14-1 1m13.75 18.25-1.25 1.42M17.775 5.654a15.68 15.68 0 0 0-12.121 12.12M18.8 9.3a1 1 0 0 0 2.1 7.7M21.964 20.732a1 1 0 0 1-1.232 1.232l-18-5a1 1 0 0 1-.695-1.232A19.68 19.68 0 0 1 15.732 2.037a1 1 0 0 1 1.232.695z' },
  { key: 'sandwich', name: 'Sandwich', group: 'Food & Drink', tags: 'sandwich food snack dish restaurant lunch meal', d: 'm2.37 11.223 8.372-6.777a2 2 0 0 1 2.516 0l8.371 6.777M21 15a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-5.25M3 15a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h9m6.67 15 6.13 4.6a2 2 0 0 0 2.8-.4l3.15-4.2M3 11h18a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-18a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1z' },
  { key: 'cake-slice', name: 'Cake Slice', group: 'Food & Drink', tags: 'cake slice birthday birthdate celebration party surprise gateaux dessert candles', d: 'M7 7a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M7.2 7.9 3 11v9c0 .6.4 1 1 1h16c.6 0 1-.4 1-1v-9c0-2-3-6-7-8l-3.6 2.6M16 13H3M16 17H3' },
  { key: 'ice-cream-cone', name: 'Ice Cream Cone', group: 'Food & Drink', tags: 'ice cream cone gelato food', d: 'm7 11 4.08 10.35a1 1 0 0 0 1.84 0L17 11M17 7A5 5 0 0 0 7 7M17 7a2 2 0 0 1 0 4H7a2 2 0 0 1 0-4' },
  { key: 'beer', name: 'Beer', group: 'Food & Drink', tags: 'beer alcohol bar beverage brewery drink', d: 'M17 11h1a3 3 0 0 1 0 6h-1M9 12v6M13 12v6M14 7.5c-1 0-1.44.5-3 .5s-2-.5-3-.5-1.72.5-2.5.5a2.5 2.5 0 0 1 0-5c.78 0 1.57.5 2.5.5S9.44 2 11 2s2 1.5 3 1.5 1.72-.5 2.5-.5a2.5 2.5 0 0 1 0 5c-.78 0-1.5-.5-2.5-.5ZM5 8v12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8' },
  { key: 'wine', name: 'Wine', group: 'Food & Drink', tags: 'wine alcohol beverage bar drink glass sommelier vineyard winery', d: 'M8 22h8M7 10h10M12 15v7M12 15a5 5 0 0 0 5-5c0-2-.5-4-2-8H9c-1.5 4-2 6-2 8a5 5 0 0 0 5 5Z' },
  { key: 'cup-soda', name: 'Cup Soda', group: 'Food & Drink', tags: 'cup soda beverage cup drink soda straw water', d: 'm6 8 1.75 12.28a2 2 0 0 0 2 1.72h4.54a2 2 0 0 0 2-1.72L18 8M5 8h14M7 15a6.47 6.47 0 0 1 5 0 6.47 6.47 0 0 0 5 0m12 8 1-6h2' },
  { key: 'apple', name: 'Apple', group: 'Food & Drink', tags: 'apple fruit food', d: 'M12 20.94c1.5 0 2.75 1.06 4 1.06 3 0 6-8 6-12.22A4.91 4.91 0 0 0 17 5c-2.22 0-4 1.44-5 2-1-.56-2.78-2-5-2a4.9 4.9 0 0 0-5 4.78C2 14 5 22 8 22c1.25 0 2.5-1.06 4-1.06ZM10 2c1 .5 2 2 2 5' },
  { key: 'croissant', name: 'Croissant', group: 'Food & Drink', tags: 'croissant bakery cooking food pastry', d: 'm4.6 13.11 5.79-3.21c1.89-1.05 4.79 1.78 3.71 3.71l-3.22 5.81C8.8 23.16.79 15.23 4.6 13.11Zm10.5 9.5-1-2.29C9.2 6.48 8.8 6 8 6H4.5C2.79 6 2 6.5 2 8.5a7.71 7.71 0 0 0 2 4.83M8 6c0-1.55.24-4-2-4-2 0-2.5 2.17-2.5 4m14.5 13.5 2.29 1c.73.3 1.21.7 1.21 1.5v3.5c0 1.71-.5 2.5-2.5 2.5a7.71 7.71 0 0 1-4.83-2M18 16c1.55 0 4-.24 4 2 0 2-2.17 2.5-4 2.5' },
  { key: 'soup', name: 'Soup', group: 'Food & Drink', tags: 'soup food dish restaurant course meal bowl starter', d: 'M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9ZM7 21h10M19.5 12 22 6M16.25 3c.27.1.8.53.75 1.36-.06.83-.93 1.2-1 2.02-.05.78.34 1.24.73 1.62M11.25 3c.27.1.8.53.74 1.36-.05.83-.93 1.2-.98 2.02-.06.78.33 1.24.72 1.62M6.25 3c.27.1.8.53.75 1.36-.06.83-.93 1.2-1 2.02-.05.78.34 1.24.74 1.62' },
  { key: 'salad', name: 'Salad', group: 'Food & Drink', tags: 'salad food vegetarian dish restaurant course meal side vegetables', d: 'M7 21h10M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9ZM11.38 12a2.4 2.4 0 0 1-.4-4.77 2.4 2.4 0 0 1 3.2-2.77 2.4 2.4 0 0 1 3.47-.63 2.4 2.4 0 0 1 3.37 3.37 2.4 2.4 0 0 1-1.1 3.7 2.51 2.51 0 0 1 .03 1.1m13 12 4-4M10.9 7.25A3.99 3.99 0 0 0 4 10c0 .73.2 1.41.54 2' },
  { key: 'egg-fried', name: 'Egg Fried', group: 'Food & Drink', tags: 'egg fried food breakfast', d: 'M8 12.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M3 8c0-3.5 2.5-6 6.5-6 5 0 4.83 3 7.5 5s5 2 5 6c0 4.5-2.5 6.5-7 6.5-2.5 0-2.5 2.5-6 2.5s-7-2-7-5.5c0-3 1.5-3 1.5-5C3.5 10 3 9 3 8Z' },
  { key: 'popcorn', name: 'Popcorn', group: 'Food & Drink', tags: 'popcorn cinema movies films salted sweet sugar candy snack', d: 'M18 8a2 2 0 0 0 0-4 2 2 0 0 0-4 0 2 2 0 0 0-4 0 2 2 0 0 0-4 0 2 2 0 0 0 0 4M10 22 9 8m14 22 1-14M20 8c.5 0 .9.4.8 1l-2.6 12c-.1.5-.7 1-1.2 1H7c-.6 0-1.1-.4-1.2-1L3.2 9c-.1-.6.3-1 .8-1Z' },
  { key: 'candy', name: 'Candy', group: 'Food & Drink', tags: 'candy sugar food sweet', d: 'm9.5 7.5-2 2a4.95 4.95 0 1 0 7 7l2-2a4.95 4.95 0 1 0-7-7ZM14 6.5v10M10 7.5v10m16 7 1-5 1.37.68A3 3 0 0 0 19.7 3H21v1.3c0 .46.1.92.32 1.33L22 7l-5 1m8 17-1 5-1.37-.68A3 3 0 0 0 4.3 21H3v-1.3a3 3 0 0 0-.32-1.33L2 17l5-1' },
  { key: 'cookie', name: 'Cookie', group: 'Food & Drink', tags: 'cookie biscuit privacy legal food', d: 'M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5M8.5 8.5v.01M16 15.5v.01M12 12v.01M11 17v.01M7 14v.01' },
  { key: 'fish', name: 'Fish', group: 'Food & Drink', tags: 'fish dish restaurant course meal seafood pet sea marine', d: 'M6.5 12c.94-3.46 4.94-6 8.5-6 3.56 0 6.06 2.54 7 6-.94 3.47-3.44 6-7 6s-7.56-2.53-8.5-6ZM18 12v.5M16 17.93a9.77 9.77 0 0 1 0-11.86M7 10.67C7 8 5.58 5.97 2.73 5.5c-1 1.5-1 5 .23 6.5-1.24 1.5-1.24 5-.23 6.5C5.58 18.03 7 16 7 13.33M10.46 7.26C10.2 5.88 9.17 4.24 8 3h5.8a2 2 0 0 1 1.98 1.67l.23 1.4m16.01 17.93-.23 1.4A2 2 0 0 1 13.8 21H9.5a5.96 5.96 0 0 0 1.49-3.98' },
  { key: 'beef', name: 'Beef', group: 'Food & Drink', tags: 'beef food dish restaurant course meal meat bbq steak', d: 'M10 8.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0M12.5 2a6.5 6.5 0 0 0-6.22 4.6c-1.1 3.13-.78 3.9-3.18 6.08A3 3 0 0 0 5 18c4 0 8.4-1.8 11.4-4.3A6.5 6.5 0 0 0 12.5 2Zm18.5 6 2.19 4.5a6.48 6.48 0 0 1 .31 2 6.49 6.49 0 0 1-2.6 5.2C15.4 20.2 11 22 7 22a3 3 0 0 1-2.68-1.66L2.4 16.5' },
  { key: 'milk', name: 'Milk', group: 'Food & Drink', tags: 'milk lactose bottle beverage drink water diet', d: 'M8 2h8M9 2v2.789a4 4 0 0 1-.672 2.219l-.656.984A4 4 0 0 0 7 10.212V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-9.789a4 4 0 0 0-.672-2.219l-.656-.984A4 4 0 0 1 15 4.788V2M7 15a6.472 6.472 0 0 1 5 0 6.47 6.47 0 0 0 5 0' },
  { key: 'house', name: 'House', group: 'Home & Bills', tags: 'house home living building residence architecture', d: 'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' },
  { key: 'sofa', name: 'Sofa', group: 'Home & Bills', tags: 'sofa armchair furniture leisure lounge loveseat couch', d: 'M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3M2 16a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0zM4 18v2M20 18v2M12 4v9' },
  { key: 'lamp', name: 'Lamp', group: 'Home & Bills', tags: 'lamp lighting household home furniture', d: 'M8 2h8l4 10H4L8 2ZM12 12v6M8 22v-2c0-1.1.9-2 2-2h4a2 2 0 0 1 2 2v2H8Z' },
  { key: 'bed', name: 'Bed', group: 'Home & Bills', tags: 'bed sleep hotel furniture', d: 'M2 4v16M2 8h18a2 2 0 0 1 2 2v10M2 17h20M6 8v9' },
  { key: 'bath', name: 'Bath', group: 'Home & Bills', tags: 'bath amenities services bathroom shower', d: 'M10 4 8 6M17 19v2M2 12h20M7 19v2M9 5 7.621 3.621A2.121 2.121 0 0 0 4 5v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5' },
  { key: 'plug', name: 'Plug', group: 'Home & Bills', tags: 'plug electricity energy electronics socket outlet', d: 'M12 22v-5M9 8V2M15 8V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z' },
  { key: 'lightbulb', name: 'Lightbulb', group: 'Home & Bills', tags: 'lightbulb idea bright lights', d: 'M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4' },
  { key: 'droplet', name: 'Droplet', group: 'Home & Bills', tags: 'droplet water weather liquid fluid wet moisture damp bead', d: 'M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z' },
  { key: 'flame', name: 'Flame', group: 'Home & Bills', tags: 'flame fire lit burning spark embers smoke firefighter fireman', d: 'M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z' },
  { key: 'wifi', name: 'Wifi', group: 'Home & Bills', tags: 'wifi connection signal wireless', d: 'M12 20h.01M2 8.82a15 15 0 0 1 20 0M5 12.859a10 10 0 0 1 14 0M8.5 16.429a5 5 0 0 1 7 0' },
  { key: 'key', name: 'Key', group: 'Home & Bills', tags: 'key password login authentication secure unlock keychain key ring fob', d: 'm15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4m21 2-9.6 9.6M2 15.5a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0 -11 0' },
  { key: 'hammer', name: 'Hammer', group: 'Home & Bills', tags: 'hammer mallet nails diy toolbox build construction', d: 'm15 12-8.373 8.373a1 1 0 1 1-3-3L12 9m18 15 4-4m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172V7l-2.26-2.26a6 6 0 0 0-4.202-1.756L9 2.96l.92.82A6.18 6.18 0 0 1 12 8.4V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5' },
  { key: 'wrench', name: 'Wrench', group: 'Home & Bills', tags: 'wrench account settings spanner diy toolbox build construction', d: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z' },
  { key: 'paint-roller', name: 'Paint Roller', group: 'Home & Bills', tags: 'paint roller brush color colour decoration diy', d: 'M4 2h12a2 2 0 0 1 2 2v2a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-2a2 2 0 0 1 2 -2zM10 16v-2a2 2 0 0 1 2-2h8a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 16h2a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1z' },
  { key: 'trash-2', name: 'Trash', group: 'Home & Bills', tags: 'trash 2 garbage delete remove bin', d: 'M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2M10 11L10 17M14 11L14 17' },
  { key: 'receipt', name: 'Receipt', group: 'Home & Bills', tags: 'receipt bill voucher slip check counterfoil currency dollar usd', d: 'M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1ZM16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8M12 17.5v-11' },
  { key: 'car', name: 'Car', group: 'Transport', tags: 'car vehicle drive trip journey', d: 'M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2M5 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M9 17h6M15 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0' },
  { key: 'bus', name: 'Bus', group: 'Transport', tags: 'bus bus vehicle transport trip', d: 'M8 6v6M15 6v6M2 12h19.6M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3M5 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M9 18h5M14 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0' },
  { key: 'train-front', name: 'Train', group: 'Transport', tags: 'train front railway metro subway underground high-speed bullet fast track', d: 'M8 3.1V7a4 4 0 0 0 8 0V3.1m9 15-1-1m15 15 1-1M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5Zm8 19-2 3m16 19 2 3' },
  { key: 'bike', name: 'Bike', group: 'Transport', tags: 'bike bicycle transport trip', d: 'M15 17.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M2 17.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M14 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M12 17.5V14l-3-3 4-3 2 3h2' },
  { key: 'plane', name: 'Plane', group: 'Transport', tags: 'plane plane trip airplane', d: 'M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z' },
  { key: 'ship', name: 'Ship', group: 'Transport', tags: 'ship boat knots nautical mile maritime sailing yacht cruise ocean liner', d: 'M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1 .6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1M19.38 20A11.6 11.6 0 0 0 21 14l-9-4-9 4c0 2.9.94 5.34 2.81 7.76M19 13V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6M12 10v4M12 2v3' },
  { key: 'fuel', name: 'Fuel', group: 'Transport', tags: 'fuel filling-station gas petrol tank', d: 'M3 22L15 22M4 9L14 9M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2a2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5' },
  { key: 'car-taxi-front', name: 'Car Taxi', group: 'Transport', tags: 'car taxi front cab vehicle drive trip journey', d: 'M10 2h4m21 8-2 2-1.5-3.7A2 2 0 0 0 15.646 5H8.4a2 2 0 0 0-1.903 1.257L5 10 3 8M7 14h.01M17 14h.01M5 10h14a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-4a2 2 0 0 1 2 -2zM5 18v2M19 18v2' },
  { key: 'map-pin', name: 'Map Pin', group: 'Transport', tags: 'map pin location waypoint marker drop', d: 'M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0M9 10a3 3 0 1 0 6 0a3 3 0 1 0 -6 0' },
  { key: 'parking-meter', name: 'Parking Meter', group: 'Transport', tags: 'parking meter driving car park pay sidewalk pavement', d: 'M11 15h2M12 12v3M12 19v3M15.282 19a1 1 0 0 0 .948-.68l2.37-6.988a7 7 0 1 0-13.2 0l2.37 6.988a1 1 0 0 0 .948.68zM9 9a3 3 0 1 1 6 0' },
  { key: 'shopping-bag', name: 'Shopping Bag', group: 'Shopping', tags: 'shopping bag ecommerce cart purchase store', d: 'M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4ZM3 6h18M16 10a4 4 0 0 1-8 0' },
  { key: 'shopping-cart', name: 'Shopping Cart', group: 'Shopping', tags: 'shopping cart trolley cart basket e-commerce store purchase products items', d: 'M7 21a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M18 21a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12' },
  { key: 'shirt', name: 'Shirt', group: 'Shopping', tags: 'shirt t-shirt shopping store clothing clothes', d: 'M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z' },
  { key: 'gem', name: 'Gem', group: 'Shopping', tags: 'gem diamond crystal ruby jewellery price special present gift', d: 'M6 3h12l4 6-10 13L2 9ZM11 3 8 9l4 13 4-13-3-6M2 9h20' },
  { key: 'watch', name: 'Watch', group: 'Shopping', tags: 'watch clock time', d: 'M6 12a6 6 0 1 0 12 0a6 6 0 1 0 -12 0M12 10L12 12L13 13m16.13 7.66-.81-4.05a2 2 0 0 0-2-1.61h-2.68a2 2 0 0 0-2 1.61l-.78 4.05m7.88 16.36.8 4a2 2 0 0 0 2 1.61h2.72a2 2 0 0 0 2-1.61l.81-4.05' },
  { key: 'glasses', name: 'Glasses', group: 'Shopping', tags: 'glasses glasses spectacles', d: 'M2 15a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M14 15a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M14 15a2 2 0 0 0-2-2 2 2 0 0 0-2 2M2.5 13 5 7c.7-1.3 1.4-2 3-2M21.5 13 19 7c-.7-1.3-1.5-2-3-2' },
  { key: 'scissors', name: 'Scissors', group: 'Shopping', tags: 'scissors cut snip chop stationery crafts', d: 'M3 6a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M8.12 8.12 12 12M20 4 8.12 15.88M3 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M14.8 14.8 20 20' },
  { key: 'store', name: 'Store', group: 'Shopping', tags: 'store shop supermarket stand boutique building', d: 'm2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4M2 7h20M22 7v3a2 2 0 0 1-2 2a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7' },
  { key: 'package', name: 'Package', group: 'Shopping', tags: 'package box container storage sealed delivery undelivered unopened packed', d: 'M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73zM12 22V12m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7m7.5 4.27 9 5.15' },
  { key: 'tag', name: 'Tag', group: 'Shopping', tags: 'tag label badge ticket mark', d: 'M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42zM7 7.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0' },
  { key: 'gift', name: 'Gift', group: 'Shopping', tags: 'gift present box birthday party', d: 'M4 8h16a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-16a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1zM12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5' },
  { key: 'heart-pulse', name: 'Heart Pulse', group: 'Health & Fitness', tags: 'heart pulse heartbeat pulse health medical blood pressure cardiac systole diastole', d: 'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7ZM3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27' },
  { key: 'pill', name: 'Pill', group: 'Health & Fitness', tags: 'pill medicine medication drug prescription tablet pharmacy', d: 'm10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Zm8.5 8.5 7 7' },
  { key: 'stethoscope', name: 'Stethoscope', group: 'Health & Fitness', tags: 'stethoscope phonendoscope medical heart lungs sound', d: 'M11 2v2M5 2v2M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1M8 15a6 6 0 0 0 12 0v-3M18 10a2 2 0 1 0 4 0a2 2 0 1 0 -4 0' },
  { key: 'syringe', name: 'Syringe', group: 'Health & Fitness', tags: 'syringe medicine medical needle pump plunger nozzle blood', d: 'm18 2 4 4m17 7 3-3M19 9 8.7 19.3c-1 1-2.5 1-3.4 0l-.6-.6c-1-1-1-2.5 0-3.4L15 5m9 11 4 4m5 19-3 3m14 4 6 6' },
  { key: 'hospital', name: 'Hospital', group: 'Health & Fitness', tags: 'hospital infirmary sanatorium healthcare doctor hospice clinic emergency room ward', d: 'M12 6v4M14 14h-4M14 18h-4M14 8h-4M18 12h2a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h2M18 22V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v18' },
  { key: 'dumbbell', name: 'Dumbbell', group: 'Health & Fitness', tags: 'dumbbell barbell weight workout gym', d: 'M14.4 14.4 9.6 9.6M18.657 21.485a2 2 0 1 1-2.829-2.828l-1.767 1.768a2 2 0 1 1-2.829-2.829l6.364-6.364a2 2 0 1 1 2.829 2.829l-1.768 1.767a2 2 0 1 1 2.828 2.829zm21.5 21.5-1.4-1.4M3.9 3.9 2.5 2.5M6.404 12.768a2 2 0 1 1-2.829-2.829l1.768-1.767a2 2 0 1 1-2.828-2.829l2.828-2.828a2 2 0 1 1 2.829 2.828l1.767-1.768a2 2 0 1 1 2.829 2.829z' },
  { key: 'activity', name: 'Activity', group: 'Health & Fitness', tags: 'activity pulse action motion movement exercise fitness healthcare heart rate monitor', d: 'M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2' },
  { key: 'brain', name: 'Brain', group: 'Health & Fitness', tags: 'brain medical mind intellect cerebral consciousness genius artificial intelligence ai', d: 'M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18ZM12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18ZM15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4M17.599 6.5a3 3 0 0 0 .399-1.375M6.003 5.125A3 3 0 0 0 6.401 6.5M3.477 10.896a4 4 0 0 1 .585-.396M19.938 10.5a4 4 0 0 1 .585.396M6 18a4 4 0 0 1-1.967-.516M19.967 17.484A4 4 0 0 1 18 18' },
  { key: 'gamepad-2', name: 'Gamepad', group: 'Leisure', tags: 'gamepad 2 console', d: 'M6 11L10 11M8 9L8 13M15 12L15.01 12M18 10L18.01 10M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z' },
  { key: 'film', name: 'Film', group: 'Leisure', tags: 'film movie video reel camera cinema entertainment', d: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2zM7 3v18M3 7.5h4M3 12h18M3 16.5h4M17 3v18M17 7.5h4M17 16.5h4' },
  { key: 'music', name: 'Music', group: 'Leisure', tags: 'music note quaver eighth note', d: 'M9 18V5l12-2v13M3 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M15 16a3 3 0 1 0 6 0a3 3 0 1 0 -6 0' },
  { key: 'headphones', name: 'Headphones', group: 'Leisure', tags: 'headphones music audio sound', d: 'M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3' },
  { key: 'tv', name: 'Tv', group: 'Leisure', tags: 'tv television stream display widescreen high-definition hd 1080p 4k', d: 'M4 7h16a2 2 0 0 1 2 2v11a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2zM17 2L12 7L7 2' },
  { key: 'book-open', name: 'Book Open', group: 'Leisure', tags: 'book open reading pages booklet magazine leaflet pamphlet library writing', d: 'M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z' },
  { key: 'camera', name: 'Camera', group: 'Leisure', tags: 'camera photo webcam video', d: 'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3zM9 13a3 3 0 1 0 6 0a3 3 0 1 0 -6 0' },
  { key: 'palette', name: 'Palette', group: 'Leisure', tags: 'palette colors colours theme scheme paint watercolor watercolour artist', d: 'M13 6.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M17 10.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M8 7.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M6 12.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z' },
  { key: 'tent', name: 'Tent', group: 'Leisure', tags: 'tent tipi teepee wigwam lodge camping campsite holiday retreat', d: 'M3.5 21 14 3M20.5 21 10 3M15.5 21 12 15l-3.5 6M2 21h20' },
  { key: 'mountain', name: 'Mountain', group: 'Leisure', tags: 'mountain climb hike rock', d: 'm8 3 4 8 5-5 5 15H2L8 3z' },
  { key: 'umbrella', name: 'Umbrella', group: 'Leisure', tags: 'umbrella rain weather', d: 'M22 12a10.06 10.06 1 0 0-20 0ZM12 12v8a2 2 0 0 0 4 0M12 2v1' },
  { key: 'ticket', name: 'Ticket', group: 'Leisure', tags: 'ticket entry pass voucher event concert show perforated dashed', d: 'M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2ZM13 5v2M13 17v2M13 11v2' },
  { key: 'party-popper', name: 'Party Popper', group: 'Leisure', tags: 'party popper emoji congratulations celebration party tada 🎉 🎊 excitement', d: 'M5.8 11.3 2 22l10.7-3.79M4 3h.01M22 8h.01M15 2h.01M22 20h.01m22 2-2.24.75a2.9 2.9 0 0 0-1.96 3.12c.1.86-.57 1.63-1.45 1.63h-.38c-.86 0-1.6.6-1.76 1.44L14 10m22 13-.82-.33c-.86-.34-1.82.2-1.98 1.11c-.11.7-.72 1.22-1.43 1.22H17m11 2 .33.82c.34.86-.2 1.82-1.11 1.98C9.52 4.9 9 5.52 9 6.23V7M11 13c1.93 1.93 2.83 4.17 2 5-.83.83-3.07-.07-5-2-1.93-1.93-2.83-4.17-2-5 .83-.83 3.07.07 5 2Z' },
  { key: 'trophy', name: 'Trophy', group: 'Leisure', tags: 'trophy prize sports winner achievement award', d: 'M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0 0 12 0V2Z' },
  { key: 'guitar', name: 'Guitar', group: 'Leisure', tags: 'guitar acoustic instrument strings riff rock band country concert', d: 'm11.9 12.1 4.514-4.514M20.1 2.3a1 1 0 0 0-1.4 0l-1.114 1.114A2 2 0 0 0 17 4.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 17.828 7h1.344a2 2 0 0 0 1.414-.586L21.7 5.3a1 1 0 0 0 0-1.4zm6 16 2 2M8.2 9.9C8.7 8.8 9.8 8 11 8c2.8 0 5 2.2 5 5 0 1.2-.8 2.3-1.9 2.8l-.9.4A2 2 0 0 0 12 18a4 4 0 0 1-4 4c-3.3 0-6-2.7-6-6a4 4 0 0 1 4-4 2 2 0 0 0 1.8-1.2zM11 12.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0' },
  { key: 'baby', name: 'Baby', group: 'Family & Pets', tags: 'baby child childproof children', d: 'M9 12h.01M15 12h.01M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5M19 6.3a9 9 0 0 1 1.8 3.9 2 2 0 0 1 0 3.6 9 9 0 0 1-17.6 0 2 2 0 0 1 0-3.6A9 9 0 0 1 12 3c2 0 3.5 1.1 3.5 2.5s-.9 2.5-2 2.5c-.8 0-1.5-.4-1.5-1' },
  { key: 'dog', name: 'Dog', group: 'Family & Pets', tags: 'dog animal pet puppy hound canine', d: 'M11.25 16.25h1.5L12 17zM16 14v.5M4.42 11.247A13.152 13.152 0 0 0 4 14.556C4 18.728 7.582 21 12 21s8-2.272 8-6.444a11.702 11.702 0 0 0-.493-3.309M8 14v.5M8.5 8.5c-.384 1.05-1.083 2.028-2.344 2.5-1.931.722-3.576-.297-3.656-1-.113-.994 1.177-6.53 4-7 1.923-.321 3.651.845 3.651 2.235A7.497 7.497 0 0 1 14 5.277c0-1.39 1.844-2.598 3.767-2.277 2.823.47 4.113 6.006 4 7-.08.703-1.725 1.722-3.656 1-1.261-.472-1.855-1.45-2.239-2.5' },
  { key: 'cat', name: 'Cat', group: 'Family & Pets', tags: 'cat animal pet kitten feline', d: 'M12 5c.67 0 1.35.09 2 .26 1.78-2 5.03-2.84 6.42-2.26 1.4.58-.42 7-.42 7 .57 1.07 1 2.24 1 3.44C21 17.9 16.97 21 12 21s-9-3-9-7.56c0-1.25.5-2.4 1-3.44 0 0-1.89-6.42-.5-7 1.39-.58 4.72.23 6.5 2.23A9.04 9.04 0 0 1 12 5ZM8 14v.5M16 14v.5M11.25 16.25h1.5L12 17l-.75-.75Z' },
  { key: 'paw-print', name: 'Paw Print', group: 'Family & Pets', tags: 'paw print pets vets veterinarian domesticated cat dog bear', d: 'M9 4a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M16 8a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M18 16a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z' },
  { key: 'bone', name: 'Bone', group: 'Family & Pets', tags: 'bone health skeleton skull death pets dog', d: 'M17 10c.7-.7 1.69 0 2.5 0a2.5 2.5 0 1 0 0-5 .5.5 0 0 1-.5-.5 2.5 2.5 0 1 0-5 0c0 .81.7 1.8 0 2.5l-7 7c-.7.7-1.69 0-2.5 0a2.5 2.5 0 0 0 0 5c.28 0 .5.22.5.5a2.5 2.5 0 1 0 5 0c0-.81-.7-1.8 0-2.5Z' },
  { key: 'users', name: 'Users', group: 'Family & Pets', tags: 'users group people', d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M5 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75' },
  { key: 'heart-handshake', name: 'Heart Handshake', group: 'Family & Pets', tags: 'heart handshake agreement charity help deal terms emotion together handshake', d: 'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7ZM12 5 9.04 7.96a2.17 2.17 0 0 0 0 3.08c.82.82 2.13.85 3 .07l2.07-1.9a2.82 2.82 0 0 1 3.79 0l2.96 2.66m18 15-2-2m15 18-2-2' },
  { key: 'hand-heart', name: 'Hand Heart', group: 'Family & Pets', tags: 'hand heart love like emotion', d: 'M11 14h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 16m7 20 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9m2 15 6 6M19.5 8.5c.7-.7 1.5-1.6 1.5-2.7A2.73 2.73 0 0 0 16 4a2.78 2.78 0 0 0-5 1.8c0 1.2.8 2 1.5 2.8L16 12Z' },
  { key: 'graduation-cap', name: 'Graduation Cap', group: 'Work & Study', tags: 'graduation cap school university learn study mortarboard education ceremony academic', d: 'M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0zM22 10v6M6 12.5V16a6 3 0 0 0 12 0v-3.5' },
  { key: 'briefcase', name: 'Briefcase', group: 'Work & Study', tags: 'briefcase work bag baggage folder', d: 'M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16M4 6h16a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2z' },
  { key: 'laptop', name: 'Laptop', group: 'Work & Study', tags: 'laptop computer screen remote', d: 'M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16' },
  { key: 'pen-tool', name: 'Pen Tool', group: 'Work & Study', tags: 'pen tool vector drawing path', d: 'M15.707 21.293a1 1 0 0 1-1.414 0l-1.586-1.586a1 1 0 0 1 0-1.414l5.586-5.586a1 1 0 0 1 1.414 0l1.586 1.586a1 1 0 0 1 0 1.414zm18 13-1.375-6.874a1 1 0 0 0-.746-.776L3.235 2.028a1 1 0 0 0-1.207 1.207L5.35 15.879a1 1 0 0 0 .776.746L13 18m2.3 2.3 7.286 7.286M9 11a2 2 0 1 0 4 0a2 2 0 1 0 -4 0' },
  { key: 'book', name: 'Book', group: 'Work & Study', tags: 'book reading paperback booklet magazine leaflet pamphlet tome library', d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20' },
  { key: 'backpack', name: 'Backpack', group: 'Work & Study', tags: 'backpack bag hiking travel camping school childhood', d: 'M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM8 10h8M8 18h8M8 22v-6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v6M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2' },
  { key: 'school', name: 'School', group: 'Work & Study', tags: 'school building education childhood university learning campus scholar student', d: 'M14 22v-4a2 2 0 1 0-4 0v4m18 10 3.447 1.724a1 1 0 0 1 .553.894V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-7.382a1 1 0 0 1 .553-.894L6 10M18 5v17m4 6 7.106-3.553a2 2 0 0 1 1.788 0L20 6M6 5v17M10 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0' },
  { key: 'newspaper', name: 'Newspaper', group: 'Work & Study', tags: 'newspaper news feed home magazine article headline', d: 'M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2M18 14h-8M15 18h-5M10 6h8v4h-8V6Z' },
  { key: 'printer', name: 'Printer', group: 'Work & Study', tags: 'printer fax office device', d: 'M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6M7 14h10a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1z' },
  { key: 'wallet', name: 'Wallet', group: 'Money', tags: 'wallet money finance pocket', d: 'M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4' },
  { key: 'credit-card', name: 'Credit Card', group: 'Money', tags: 'credit card bank purchase payment cc', d: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2zM2 10L22 10' },
  { key: 'piggy-bank', name: 'Piggy Bank', group: 'Money', tags: 'piggy bank money savings', d: 'M19 5c-1.5 0-2.8 1.4-3 2-3.5-1.5-11-.3-11 5 0 1.8 0 3 2 4.5V20h4v-2h3v2h4v-4c1-.5 1.7-1 2-2h2v-4h-2c0-1-.5-1.5-1-2V5zM2 9v1c0 1.1.9 2 2 2h1M16 11h.01' },
  { key: 'banknote', name: 'Banknote', group: 'Money', tags: 'banknote currency money payment', d: 'M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2zM10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M6 12h.01M18 12h.01' },
  { key: 'landmark', name: 'Landmark', group: 'Money', tags: 'landmark bank building capitol finance money', d: 'M3 22L21 22M6 18L6 11M10 18L10 11M14 18L14 11M18 18L18 11M12 2L20 7L4 7z' },
  { key: 'hand-coins', name: 'Hand Coins', group: 'Money', tags: 'hand coins savings banking money finance offers mortgage payment received', d: 'M11 15h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 17m7 21 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9m2 16 6 6M13.1 9a2.9 2.9 0 1 0 5.8 0a2.9 2.9 0 1 0 -5.8 0M3 5a3 3 0 1 0 6 0a3 3 0 1 0 -6 0' },
  { key: 'coins', name: 'Coins', group: 'Money', tags: 'coins money cash finance gamble', d: 'M2 8a6 6 0 1 0 12 0a6 6 0 1 0 -12 0M18.09 10.37A6 6 0 1 1 10.34 18M7 6h1v4m16.71 13.88.7.71-2.82 2.82' },
  { key: 'percent', name: 'Percent', group: 'Money', tags: 'percent percentage modulo modulus remainder % sale discount offer', d: 'M19 5L5 19M4 6.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0M15 17.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0' },
  { key: 'smartphone', name: 'Smartphone', group: 'Tech', tags: 'smartphone phone cellphone device screen', d: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-16a2 2 0 0 1 2 -2zM12 18h.01' },
  { key: 'monitor', name: 'Monitor', group: 'Tech', tags: 'monitor tv screen display virtual machine vm', d: 'M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2zM8 21L16 21M12 17L12 21' },
  { key: 'cloud', name: 'Cloud', group: 'Tech', tags: 'cloud weather', d: 'M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z' },
  { key: 'phone', name: 'Phone', group: 'Tech', tags: 'phone call', d: 'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z' },
  { key: 'mail', name: 'Mail', group: 'Tech', tags: 'mail email message letter unread', d: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2zm22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7' },
  { key: 'router', name: 'Router', group: 'Tech', tags: 'router computer server cloud', d: 'M4 14h16a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-4a2 2 0 0 1 2 -2zM6.01 18H6M10.01 18H10M15 10v4M17.84 7.17a4 4 0 0 0-5.66 0M20.66 4.34a8 8 0 0 0-11.31 0' },
  { key: 'sparkles', name: 'Sparkles', group: 'Other', tags: 'sparkles stars effect filter night magic', d: 'M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0zM20 3v4M22 5h-4M4 17v2M5 18H3' },
  { key: 'star', name: 'Star', group: 'Other', tags: 'star bookmark favorite like review rating', d: 'M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z' },
  { key: 'leaf', name: 'Leaf', group: 'Other', tags: 'leaf sustainability nature energy plant autumn', d: 'M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10ZM2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12' },
  { key: 'sprout', name: 'Sprout', group: 'Other', tags: 'sprout leaf nature plant', d: 'M7 20h10M10 20c5.5-2.5.8-6.4 3-10M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8zM14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z' },
  { key: 'flower-2', name: 'Flower', group: 'Other', tags: 'flower 2 sustainability nature plant', d: 'M12 5a3 3 0 1 1 3 3m-3-3a3 3 0 1 0-3 3m3-3v1M9 8a3 3 0 1 0 3 3M9 8h1m5 0a3 3 0 1 1-3 3m3-3h-1m-2 3v-1M10 8a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M12 10v12M12 22c4.2 0 7-1.667 7-5-4.2 0-7 1.667-7 5ZM12 22c-4.2 0-7-1.667-7-5 4.2 0 7 1.667 7 5Z' },
  { key: 'sun', name: 'Sun', group: 'Other', tags: 'sun brightness weather light summer', d: 'M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M12 2v2M12 20v2m4.93 4.93 1.41 1.41m17.66 17.66 1.41 1.41M2 12h2M20 12h2m6.34 17.66-1.41 1.41m19.07 4.93-1.41 1.41' },
  { key: 'heart', name: 'Heart', group: 'Other', tags: 'heart like love emotion suit playing cards', d: 'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z' },
];

// Suggested in the editor, in this order.
const CAT_SUGGESTED = ['coffee', 'utensils', 'gift', 'book-open', 'paw-print', 'plane', 'house', 'smartphone', 'dumbbell', 'gamepad-2', 'graduation-cap', 'music'];

// ===========================================================================
// Categories: the user's own list
// ===========================================================================
//
// Each category is {id, name, icon, colour, kind, catchAll?, order}:
//   id       never changes, so renaming or reordering touches no expense.
//            The 7 built-in ones keep the names expenses always stored
//            ('Food' … 'Entertainment', 'Other'); new ones get a random id.
//   icon     a key: 'sen-food' … for the app's own drawings, or a Lucide name.
//   colour   a name from CAT_PALETTE.
//   kind     'builtin' or 'custom'. catchAll marks "Other": it can be
//            renamed but never deleted.
// An expense's category is a category id. If that category was deleted, the
// expense shows under the catch-all (resolveCat), so deleting one never has
// to rewrite expenses on the server.
//
// The list is saved encrypted, in a row of its own next to the expenses
// (id CAT_ROW_PREFIX + uuid), with the same key. The server sees one more row
// of scrambled text, nothing else.

const CAT_ROW_PREFIX = 'sencats-';
const MAX_CATEGORIES = 15;
const MAX_CAT_NAME = 16;

// The app's own drawings for the built-in categories.
const BUILTIN_CAT_ICONS = {
  'sen-food': CATEGORY_ICONS.Food,
  'sen-transport': CATEGORY_ICONS.Transport,
  'sen-bills': CATEGORY_ICONS.Bills,
  'sen-shopping': CATEGORY_ICONS.Shopping,
  'sen-health': CATEGORY_ICONS.Health,
  'sen-fun': CATEGORY_ICONS.Entertainment,
  'sen-other': CATEGORY_ICONS.Other,
};

/** The list a new user starts with, in this order. */
function defaultCategories() {
  return [
    ['Food', 'Food', 'sen-food', 'Orange'],
    ['Transport', 'Transport', 'sen-transport', 'Blue'],
    ['Bills', 'Bills', 'sen-bills', 'Violet'],
    ['Shopping', 'Shopping', 'sen-shopping', 'Pink'],
    ['Health', 'Health', 'sen-health', 'Green'],
    ['Entertainment', 'Fun', 'sen-fun', 'Yellow'],
    ['Other', 'Other', 'sen-other', 'Grey'],
  ].map(([id, name, iconKey, colour], order) => ({ id, name, icon: iconKey, colour, kind: 'builtin', ...(id === 'Other' ? { catchAll: true } : {}), order }));
}

/** Back to the built-in list (sign out, Start Fresh, a new account). */
function resetCategories() {
  state.categories = defaultCategories();
  state.catRow = null;
}

/** The category with this id, or undefined. */
function findCat(id) {
  return state.categories.find((c) => c.id === id);
}

/** The catch-all ("Other"): where expenses of deleted categories go. */
function catchAllCat() {
  return state.categories.find((c) => c.catchAll) || state.categories[state.categories.length - 1];
}

/** An expense's category: its own, or the catch-all if it was deleted. */
function resolveCat(id) {
  return findCat(id) || catchAllCat();
}

/** The name a category is shown as. */
function catLabel(id) {
  return resolveCat(id).name;
}

/** A category's colours from the palette (Grey if unknown). */
function catColour(cat) {
  return CAT_PALETTE.find((p) => p.name === cat.colour) || CAT_PALETTE[6];
}

/** The outline for an icon key; the dots of "Other" if it's unknown. */
function catIconPath(key) {
  if (BUILTIN_CAT_ICONS[key]) return BUILTIN_CAT_ICONS[key];
  const found = CAT_ICONS.find((x) => x.key === key);
  return found ? found.d : BUILTIN_CAT_ICONS['sen-other'];
}

/** CSS colour variables for a category (style.css reads --tile, --tink, --bar, --dk). */
function catVars(cat) {
  const p = catColour(cat);
  return '--tile:' + p.lightBg + ';--tink:' + p.lightIcon + ';--bar:' + p.bar + ';--dk:' + p.darkBg;
}

/** An SVG icon for an icon key (decoration, like icon()). */
function catIcon(key, size = 20, strokeWidth = 2) {
  return pathIcon(catIconPath(key), size, strokeWidth);
}

/** How many expenses each category has (deleted categories count as the catch-all). */
function categoryCounts() {
  const counts = new Map();
  for (const e of state.expenses) {
    const id = resolveCat(e.category).id;
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  return counts;
}

/** Checks a list read from the server, keeping only sound entries. */
function cleanCategoryList(list) {
  if (!Array.isArray(list)) return null;
  const out = [];
  const names = new Set();
  for (const c of list) {
    if (!c || typeof c.id !== 'string' || !c.id || typeof c.name !== 'string') continue;
    const name = c.name.trim().slice(0, MAX_CAT_NAME);
    if (!name || names.has(name.toLowerCase()) || out.some((x) => x.id === c.id)) continue;
    names.add(name.toLowerCase());
    out.push({
      id: c.id, name,
      icon: typeof c.icon === 'string' ? c.icon : 'sen-other',
      colour: typeof c.colour === 'string' ? c.colour : 'Grey',
      kind: c.kind === 'builtin' ? 'builtin' : 'custom',
      ...(c.catchAll === true ? { catchAll: true } : {}),
      order: Number(c.order) || 0,
    });
  }
  if (!out.length) return null;
  out.sort((a, b) => a.order - b.order);
  // Exactly one catch-all.
  let seen = false;
  for (const c of out) {
    if (c.catchAll && !seen) seen = true;
    else delete c.catchAll;
  }
  if (!seen) out[out.length - 1].catchAll = true;
  return out.slice(0, MAX_CATEGORIES).map((c, order) => ({ ...c, order }));
}

/** True for the row that holds the category list (not an expense). */
function isCategoryRow(row) {
  return typeof row.id === 'string' && row.id.startsWith(CAT_ROW_PREFIX);
}

/**
 * Takes the category rows out of a list of stored rows and uses the newest
 * (two phones may each have made one; the older is deleted). A change made
 * on this phone that hasn't reached the server yet wins and is sent again.
 */
async function applyCategoryRows(rows, fromServer) {
  if (state.catRow && state.catRow.pending) {
    if (fromServer) pushCategories();
    return;
  }
  if (!rows.length) {
    // The server no longer has it (Start Fresh or Delete Account elsewhere).
    if (fromServer && state.catRow && state.catRow.known) resetCategories();
    return;
  }
  let best = null;
  for (const row of rows) {
    try {
      const value = state.catRow && state.catRow.id === row.id && state.catRow.data === row.data && state.catRow.value
        ? state.catRow.value
        : await SenVault.decryptSettings(state.vault.key, row.id, row.data);
      const list = value && value.v === 1 && cleanCategoryList(value.list);
      if (list && (!best || String(value.at) > String(best.value.at))) best = { row, value, list };
    } catch (err) {
      console.warn('Could not open the category list', row.id, err);
    }
  }
  if (!best) return;
  state.categories = best.list;
  // From the cache, a change not sent yet keeps waiting (sent on the next refresh).
  const waiting = !fromServer && Boolean(best.row.pending);
  state.catRow = { id: best.row.id, data: best.row.data, createdAt: best.row.createdAt, known: fromServer || Boolean(best.row.known), pending: waiting, value: best.value };
  const extra = rows.filter((r) => r.id !== best.row.id).map((r) => r.id);
  if (fromServer && extra.length) callApi('deleteMany', { ids: extra }).catch(() => { /* tried again next time */ });
}

/** The category row as cached (encrypted; never the readable list). */
function categoryStoredRow() {
  const r = state.catRow;
  return r ? { id: r.id, data: r.data, createdAt: r.createdAt, known: r.known, pending: r.pending } : null;
}

/**
 * Saves a new list: shown straight away, then encrypted and sent. If it
 * can't be sent (offline), it waits on this phone and is sent on the next
 * refresh.
 */
async function saveCategories(list) {
  state.categories = list.map((c, order) => ({ ...c, order }));
  const before = state.catRow;
  const id = before ? before.id : CAT_ROW_PREFIX + makeId();
  const value = {
    v: 1,
    at: new Date().toISOString(),
    list: state.categories.map(({ id: cid, name, icon: iconKey, colour, kind, catchAll, order }) => ({ id: cid, name, icon: iconKey, colour, kind, ...(catchAll ? { catchAll } : {}), order })),
  };
  const data = await SenVault.encryptSettings(state.vault.key, id, value);
  state.catRow = { id, data, createdAt: before ? before.createdAt : new Date().toISOString(), known: Boolean(before && before.known), pending: true, value };
  saveCache();
  pushCategories();
}

// Sends run one after another, so quick changes arrive in order.
let categoryQueue = Promise.resolve();
function pushCategories() {
  categoryQueue = categoryQueue.then(sendCategories, sendCategories);
  return categoryQueue;
}

async function sendCategories() {
  const row = state.catRow;
  if (!row || !row.pending) return;
  const body = { expense: { id: row.id, data: row.data } };
  try {
    let result;
    if (row.known) {
      try {
        result = await callApi('update', body);
      } catch (err) {
        if (err.code !== 'NOT_FOUND') throw err;
        result = await callApi('add', body);
      }
    } else {
      result = await callApi('add', body);
      // Already there (an earlier send whose answer was lost): replace it.
      if (result.duplicate) result = await callApi('update', body);
    }
    if (state.catRow && state.catRow.id === row.id) {
      state.catRow.known = true;
      if (!state.catRow.createdAt && result.expense) state.catRow.createdAt = result.expense.createdAt;
      if (state.catRow.data === row.data) state.catRow.pending = false;
      saveCache();
    }
  } catch (err) {
    if (err.code === 'AUTH' || err.code === 'NETWORK') return; // sent on the next refresh
    showToast("Couldn't save your categories: " + err.message, { isError: true });
  }
}

/** After the list changes: redraw what shows categories. */
function categoriesChanged() {
  if (!findCat(state.view.category) && state.view.category !== 'All') state.view.category = 'All';
  if (state.screen === 'form' && state.form) {
    const chosen = formCategory();
    renderCategoryGrid(chosen ? resolveCat(chosen).id : '');
  } else {
    renderCategoryGrid('');
  }
  renderAll();
}

// ---------------------------------------------------------------------------
// The Categories sheet: the list, Reorder, and New Category
// ---------------------------------------------------------------------------

/** One category's tile at a size, in its colours (light or dark). */
function catTileEl(cat, size) {
  return h('span', { class: 'tile', 'data-cat': cat.id, style: catVars(cat) + ';width:' + size + 'px;height:' + size + 'px;border-radius:' + Math.round(size / 3.1) + 'px', 'aria-hidden': 'true' },
    catIcon(cat.icon, Math.round(size * 0.45), 2));
}

/** Built-in · 3 expenses */
function catSubLine(cat, count) {
  return (cat.catchAll ? 'Catch-all' : cat.kind === 'builtin' ? 'Built-in' : 'Custom') + ' · ' + plural(count, 'expense', 'expenses');
}

/**
 * Categories: tap one to edit it; Reorder swaps the chevrons for up and
 * down buttons (no dragging needed); New Category at the foot, until 15.
 */
function openCategoriesSheet(options = {}) {
  const reorder = Boolean(options.reorder);
  const list = state.categories;
  const counts = categoryCounts();
  const full = list.length >= MAX_CATEGORIES;
  const move = (i, step) => {
    const j = i + step;
    if (j < 0 || j >= list.length) return;
    const next = list.slice();
    [next[i], next[j]] = [next[j], next[i]];
    // Keep focus on the same arrow of the moved category, or the other one at an end.
    const lands = j === 0 && step < 0 ? 'down' : j === next.length - 1 && step > 0 ? 'up' : step < 0 ? 'up' : 'down';
    const movedId = list[i].id;
    saveCategories(next);
    categoriesChanged();
    keepFocus('cat-' + lands + '-' + movedId);
    openCategoriesSheet({ reorder: true });
  };
  const text = (c) => h('span', { class: 'cat-text' }, h('span', { class: 'n' }, c.name), h('span', { class: 's' }, catSubLine(c, counts.get(c.id) || 0)));

  fillSheet({ kind: 'sheet' },
    h('div', { class: 'sheet-head' },
      h('div', { class: 't' }, h('div', null,
        h('h2', { class: 'sheet-title', id: 'sheet-title' }, 'Categories'),
        h('p', { class: 'sheet-sub' }, reorder ? 'Move a category up or down.' : 'Tap one to rename, recolour or delete it.'))),
      h('div', { class: 'head-buttons' },
        h('button', {
          type: 'button', class: 'pill-btn', 'aria-pressed': String(reorder), 'data-key': 'cats-reorder',
          onclick: () => { keepFocus('cats-reorder'); openCategoriesSheet({ reorder: !reorder }); },
        }, reorder ? 'Done' : 'Reorder'),
        closeButton())),
    h('ul', { class: 'cat-list' }, list.map((c, i) => h('li', null,
      reorder
        ? h('div', { class: 'cat-line' }, catTileEl(c, 40), text(c),
          h('button', { type: 'button', class: 'move-btn', 'aria-label': 'Move ' + c.name + ' up', 'data-key': 'cat-up-' + c.id, disabled: i === 0, onclick: () => move(i, -1) }, icon('up', 20, 2.4)),
          h('button', { type: 'button', class: 'move-btn', 'aria-label': 'Move ' + c.name + ' down', 'data-key': 'cat-down-' + c.id, disabled: i === list.length - 1, onclick: () => move(i, 1) }, icon('down', 20, 2.4)))
        : h('button', {
          type: 'button', class: 'cat-line', 'aria-label': 'Edit ' + c.name, 'aria-haspopup': 'dialog', 'data-key': 'cat-edit-' + c.id,
          onclick: () => openCategoryEditor({ id: c.id, from: 'cats' }),
        }, catTileEl(c, 40), text(c), icon('next', 18, 2))))),
    h('button', {
      type: 'button', class: 'btn btn-primary btn-big', disabled: full, 'aria-haspopup': full ? null : 'dialog',
      onclick: () => openCategoryEditor({ from: 'cats' }),
    }, full ? null : icon('plus', 20, 2.4), full ? MAX_CATEGORIES + ' Categories Is the Limit' : 'New Category'));
  openSheet();
  restoreFocus($('sheet'));
}

// ---------------------------------------------------------------------------
// The category editor (New Category / Edit Category / Choose Icon)
// ---------------------------------------------------------------------------

/**
 * Opens the editor. options: {id?, from: 'cats' | 'form'}. Closing it goes
 * back to where it was opened from.
 */
function openCategoryEditor(options) {
  const cat = options.id ? findCat(options.id) : null;
  if (!cat && state.categories.length >= MAX_CATEGORIES) return;
  const ed = {
    id: cat ? cat.id : null,
    from: options.from,
    name: cat ? cat.name : '',
    icon: cat ? cat.icon : CAT_SUGGESTED[0],
    // An icon from outside the library (the app's own drawings) stays
    // offered as "Current icon" until another is picked.
    currentIcon: cat && !CAT_ICONS.some((x) => x.key === cat.icon) ? cat.icon : null,
    colour: cat ? catColour(cat).name : CAT_PALETTE[0].name,
    tried: false,
    askDelete: false,
    lib: false,
    q: '',
  };
  renderCategoryEditor(ed, { focus: 'name' });
}

/** Where × / Escape / Back go from the editor. */
function leaveCategoryEditor(ed) {
  if (ed.from === 'cats') openCategoriesSheet();
  else closeSheet();
}

/** The problem with a name, or '' if it's fine. */
function categoryNameProblem(name, exceptId) {
  const clean = name.trim();
  if (!clean) return 'Enter a name for this category.';
  const same = state.categories.find((c) => c.id !== exceptId && c.name.toLowerCase() === clean.toLowerCase());
  return same ? 'You already have a category called ' + same.name + '.' : '';
}

/** One icon button (suggestions and library). */
function iconChoice(ed, key, label) {
  const on = ed.icon === key;
  return h('button', {
    type: 'button', class: 'icon-opt', 'aria-label': label, 'aria-pressed': String(on), 'data-key': 'icon-' + key,
    onclick: () => {
      ed.icon = key;
      if (key !== ed.currentIcon) ed.currentIcon = null;
      if (ed.lib) { ed.lib = false; renderCategoryEditor(ed, { focus: 'browse' }); return; }
      keepFocus('icon-' + key);
      renderCategoryEditor(ed);
    },
  }, catIcon(key, 22, 2));
}

/** Draws the editor (or its icon library) into the sheet. */
function renderCategoryEditor(ed, options = {}) {
  if (ed.lib) return renderIconLibrary(ed);
  const editing = Boolean(ed.id);
  const original = editing ? findCat(ed.id) : null;
  const colour = CAT_PALETTE.find((p) => p.name === ed.colour) || CAT_PALETTE[0];
  const previewCat = { id: 'preview', icon: ed.icon, colour: colour.name };
  const problem = ed.tried ? categoryNameProblem(ed.name, ed.id) : '';

  // Name: typing updates the preview in place, so the field keeps focus.
  const previewName = h('span', { class: 'n' }, ed.name.trim() || 'Your category');
  const error = h('p', { id: 'cat-name-error', class: 'note-box', role: 'alert', hidden: !problem }, icon('alert', 20, 2.2), h('span', { class: 'text' }, problem));
  const input = h('input', {
    id: 'cat-name', class: 'input', type: 'text', maxlength: String(MAX_CAT_NAME), autocomplete: 'off', placeholder: 'e.g. Coffee',
    value: ed.name, 'aria-required': 'true', 'aria-invalid': problem ? 'true' : 'false', 'aria-describedby': 'cat-name-help' + (problem ? ' cat-name-error' : ''),
  });
  input.addEventListener('input', () => {
    ed.name = input.value.slice(0, MAX_CAT_NAME);
    previewName.textContent = ed.name.trim() || 'Your category';
    if (ed.tried) {
      ed.tried = false;
      error.hidden = true;
      input.setAttribute('aria-invalid', 'false');
      input.setAttribute('aria-describedby', 'cat-name-help');
    }
  });
  input.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); save(); } });

  // Suggestions; a picked icon from the library takes the last place.
  let keys = CAT_SUGGESTED.slice();
  if (ed.currentIcon) keys = [ed.currentIcon].concat(keys.slice(0, 11));
  else if (!keys.includes(ed.icon)) keys = keys.slice(0, 11).concat(ed.icon);
  const nameOf = (key) => (key === ed.currentIcon ? 'Current icon' : (CAT_ICONS.find((x) => x.key === key) || { name: 'Icon' }).name);

  const save = () => {
    const bad = categoryNameProblem(ed.name, ed.id);
    if (bad) {
      ed.tried = true;
      renderCategoryEditor(ed, { focus: 'name' });
      return;
    }
    const name = ed.name.trim();
    if (editing && original) {
      saveCategories(state.categories.map((c) => (c.id === ed.id ? { ...c, name, icon: ed.icon, colour: ed.colour } : c)));
      categoriesChanged();
      leaveCategoryEditor(ed);
      showToast(name + ' saved');
      return;
    }
    if (state.categories.length >= MAX_CATEGORIES) return;
    const cat = { id: 'c' + makeId().replace(/-/g, '').slice(0, 15), name, icon: ed.icon, colour: ed.colour, kind: 'custom' };
    saveCategories(state.categories.concat(cat));
    categoriesChanged();
    if (ed.from === 'form') {
      closeSheet();
      selectCategory(cat.id);
    } else {
      openCategoriesSheet();
    }
    showToast(name + ' added');
  };

  const removeIt = () => {
    const cat = findCat(ed.id);
    if (!cat || cat.catchAll) return;
    saveCategories(state.categories.filter((c) => c.id !== ed.id));
    categoriesChanged();
    leaveCategoryEditor(ed);
    showToast(cat.name + ' deleted');
  };

  const used = editing ? categoryCounts().get(ed.id) || 0 : 0;
  const deleteAsk = editing && ed.askDelete && original && !original.catchAll
    ? h('div', { class: 'confirm-panel', role: 'alertdialog', 'aria-labelledby': 'cat-delete-q' },
      h('p', { id: 'cat-delete-q' }, used
        ? 'Delete ' + original.name + '? Its ' + plural(used, 'expense', 'expenses') + ' will move to ' + catchAllCat().name + '.'
        : 'Delete ' + original.name + '? No expenses use it.'),
      h('div', { class: 'sheet-actions' },
        h('button', { type: 'button', class: 'btn btn-outline', id: 'cat-keep', onclick: () => { ed.askDelete = false; renderCategoryEditor(ed, { focus: 'delete' }); } }, 'Keep'),
        h('button', { type: 'button', class: 'btn btn-danger', onclick: removeIt }, 'Delete')))
    : null;

  fillSheet({ kind: 'sheet', back: () => leaveCategoryEditor(ed) },
    sheetHead(editing ? 'Edit Category' : 'New Category'),
    h('div', { class: 'cat-preview', 'aria-hidden': 'true' },
      catTileEl(previewCat, 44),
      h('span', { class: 'cat-text' }, previewName, h('span', { class: 's' }, '9:41 AM · Preview')),
      h('span', { class: 'amt' }, rm(12))),
    h('div', { class: 'field' },
      h('label', { class: 'field-label', for: 'cat-name' }, 'Name'),
      input,
      h('p', { class: 'field-help', id: 'cat-name-help' }, 'Up to ' + MAX_CAT_NAME + ' characters.')),
    error,
    h('div', { class: 'field' },
      h('div', { class: 'field-row' },
        h('span', { class: 'field-label', id: 'cat-icon-label' }, 'Icon'),
        h('button', { type: 'button', class: 'link ink', id: 'cat-browse', onclick: () => { ed.lib = true; ed.q = ''; renderCategoryEditor(ed); } }, 'Browse Library')),
      h('div', { class: 'icon-grid', role: 'group', 'aria-labelledby': 'cat-icon-label' }, keys.map((key) => iconChoice(ed, key, nameOf(key))))),
    h('div', { class: 'field' },
      h('span', { class: 'field-label', id: 'cat-colour-label' }, 'Colour'),
      h('div', { class: 'swatches', role: 'group', 'aria-labelledby': 'cat-colour-label' },
        CAT_PALETTE.map((p) => h('button', {
          type: 'button', class: 'swatch', 'aria-label': p.name, 'aria-pressed': String(p.name === ed.colour), 'data-key': 'colour-' + p.name,
          style: 'background:' + p.bar + ';color:' + p.tick,
          onclick: () => { ed.colour = p.name; keepFocus('colour-' + p.name); renderCategoryEditor(ed); },
        }, p.name === ed.colour ? icon('check', 18, 3.2) : null)))),
    deleteAsk,
    h('button', { type: 'button', class: 'btn btn-primary btn-big', onclick: save }, editing ? 'Save Changes' : 'Add Category'),
    editing && original && !original.catchAll && !ed.askDelete
      ? h('button', { type: 'button', class: 'btn-text-danger', id: 'cat-delete', onclick: () => { ed.askDelete = true; renderCategoryEditor(ed, { focus: 'keep' }); } }, 'Delete Category')
      : null,
    editing && original && original.catchAll
      ? h('p', { class: 'cat-note' }, 'This is the catch-all category, so it can’t be deleted. Expenses from deleted categories land here.')
      : null);
  openSheet();
  restoreFocus($('sheet'));
  const focusOn = { name: 'cat-name', browse: 'cat-browse', keep: 'cat-keep', delete: 'cat-delete' }[options.focus];
  if (focusOn && $(focusOn)) $(focusOn).focus();
}

/** Choose Icon: search the library by name, group or tag. */
function renderIconLibrary(ed) {
  const back = () => { ed.lib = false; renderCategoryEditor(ed, { focus: 'browse' }); };
  const count = h('p', { class: 'field-help', role: 'status', id: 'icon-count' });
  const results = h('div', { class: 'icon-groups' });
  const draw = () => {
    const q = ed.q.trim().toLowerCase();
    const hits = CAT_ICONS.filter((x) => !q || x.name.toLowerCase().includes(q) || x.group.toLowerCase().includes(q) || x.tags.includes(q));
    count.textContent = hits.length ? plural(hits.length, 'icon', 'icons') : 'No icons match “' + ed.q.trim() + '”. Try another word.';
    const groups = [...new Set(hits.map((x) => x.group))];
    setChildren(results, groups.map((g, i) => h('section', { class: 'icon-group' },
      h('h3', { id: 'icon-group-' + i }, g),
      h('div', { class: 'icon-grid', role: 'group', 'aria-labelledby': 'icon-group-' + i },
        hits.filter((x) => x.group === g).map((x) => iconChoice(ed, x.key, x.name))))));
  };
  const search = h('input', { id: 'icon-search', class: 'input with-icon', type: 'search', autocomplete: 'off', placeholder: 'Coffee, pet, rent…', value: ed.q, 'aria-describedby': 'icon-count' });
  search.addEventListener('input', () => { ed.q = search.value; draw(); });
  draw();
  fillSheet({ kind: 'sheet', back },
    sheetHead('Choose Icon', null, { back, backLabel: 'Back to category' }),
    h('div', { class: 'field' },
      h('label', { class: 'field-label', for: 'icon-search' }, 'Search icons'),
      h('div', { class: 'input-wrap' }, h('span', { class: 'input-icon', 'aria-hidden': 'true' }, icon('search', 20, 2.2)), search),
      count),
    results);
  openSheet();
  search.focus();
}

// ---------------------------------------------------------------------------
// The picker on New / Edit Expense
// ---------------------------------------------------------------------------

/** Draws the category tiles, then ＋ for a new one, and marks the chosen one. */
function renderCategoryGrid(chosen) {
  const grid = $('category-grid');
  if (!grid) return;
  setChildren(grid,
    state.categories.map((c) => h('button', {
      type: 'button', class: 'cat-opt', 'data-cat': c.id, 'data-value': c.id, style: catVars(c),
      'aria-pressed': 'false', onclick: () => selectCategory(c.id),
    }, h('span', { class: 'top' }, h('span', { class: 'sw', 'aria-hidden': 'true' }, catIcon(c.icon, 16, 2.2)), h('span', { class: 'tick', 'aria-hidden': 'true' })),
    h('span', { class: 'name' }, c.name))),
    state.categories.length < MAX_CATEGORIES
      ? h('button', { type: 'button', class: 'cat-new', 'aria-label': 'New Category', 'aria-haspopup': 'dialog', onclick: () => openCategoryEditor({ from: 'form' }) }, icon('plus', 26, 2.4))
      : null);
  selectCategory(chosen);
}
