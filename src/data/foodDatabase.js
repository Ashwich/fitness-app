/**
 * Common Indian and everyday foods, per 100 g (cooked / as eaten, typical home recipe).
 * Values follow IFCT 2017 (NIN, India) and USDA FoodData Central; curries assume
 * ~1 tsp oil per serving. Searched instantly and offline before any network source.
 *
 * Row: [name, kcal, protein g, carbs g, fat g, serving label, serving grams, extra search words]
 */
const ROWS = [
  // Breads & grains
  ['Chapati / roti', 300, 9, 50, 7, '1 roti', 40, 'chapati roti chapatti fulka wheat'],
  ['Phulka (no oil)', 260, 9, 52, 2, '1 phulka', 30, 'roti fulka'],
  // High-protein atta (≈ 20–25 g protein per 100 g flour); check your pack and save your own.
  ['Protein roti', 265, 16, 38, 5.5, '1 roti', 40, 'roti chapati high protein atta multigrain'],
  ['Plain paratha', 326, 6.4, 45, 13, '1 paratha', 80, 'parantha'],
  ['Aloo paratha', 260, 5.5, 35, 11, '1 paratha', 120, 'potato parantha'],
  ['Paneer paratha', 280, 9, 33, 12.5, '1 paratha', 120, 'parantha'],
  ['Naan', 290, 9.6, 50.6, 5.7, '1 naan', 90, 'nan butter naan'],
  ['Puri', 330, 6.5, 40, 16, '1 puri', 25, 'poori'],
  ['Bhatura', 330, 7, 45, 13.5, '1 bhatura', 80, 'bhature chole'],
  ['White rice, cooked', 130, 2.7, 28, 0.3, '1 katori', 150, 'chawal rice plain steamed'],
  ['Brown rice, cooked', 123, 2.7, 25.6, 1, '1 katori', 150, 'chawal'],
  ['Jeera rice', 160, 3, 28, 4, '1 katori', 150, 'cumin rice'],
  ['Veg pulao', 150, 3.5, 25, 4, '1 plate', 200, 'pulav pilaf'],
  ['Veg biryani', 165, 4, 25, 5.5, '1 plate', 250, 'biriyani'],
  ['Chicken biryani', 180, 9, 20, 7, '1 plate', 300, 'biriyani'],
  ['Mutton biryani', 195, 9.5, 19, 9, '1 plate', 300, 'biriyani lamb'],
  ['Khichdi', 120, 4.5, 19, 3, '1 bowl', 200, 'khichri'],
  ['Curd rice', 125, 3.5, 20, 3.5, '1 bowl', 200, 'dahi chawal thayir sadam'],
  ['Lemon rice', 165, 3, 28, 5, '1 bowl', 180, 'chitranna'],
  ['Poha', 160, 3, 27, 4.5, '1 plate', 150, 'pohe flattened rice'],
  ['Upma', 140, 3.5, 20, 5, '1 plate', 180, 'rava suji sooji'],
  ['Idli', 130, 4, 27, 0.5, '1 idli', 40, 'idly'],
  ['Plain dosa', 165, 4, 27, 4.5, '1 dosa', 80, 'dosai'],
  ['Masala dosa', 165, 3.5, 24, 6, '1 dosa', 180, 'dosai'],
  ['Uttapam', 150, 4, 24, 4, '1 uttapam', 100, 'uthappam'],
  ['Medu vada', 290, 9, 30, 15, '1 vada', 45, 'vadai wada'],
  ['Sambar', 60, 2.8, 8, 2, '1 bowl', 150, 'sambhar'],
  ['Rasam', 30, 1, 4.5, 1, '1 bowl', 150, ''],
  ['Coconut chutney', 190, 2.5, 8, 17, '2 tbsp', 30, 'chutney'],
  ['Oats, cooked in water', 71, 2.5, 12, 1.5, '1 bowl', 200, 'porridge oatmeal'],
  ['Oats, cooked in milk', 110, 4.5, 15, 3.5, '1 bowl', 200, 'porridge oatmeal'],
  ['Rolled oats, dry', 379, 13, 68, 6.5, '40 g', 40, 'oatmeal'],
  ['Cornflakes', 357, 7.5, 84, 0.4, '1 bowl', 30, 'cereal'],
  ['Muesli', 370, 10, 66, 6, '1 bowl', 45, 'cereal granola'],
  ['White bread', 265, 9, 49, 3.2, '1 slice', 25, 'bread slice'],
  ['Brown bread', 247, 13, 41, 3.4, '1 slice', 28, 'whole wheat bread atta'],
  ['Pav', 280, 9, 52, 4, '1 pav', 40, 'bun pao'],
  ['Pasta, cooked', 158, 5.8, 31, 0.9, '1 cup', 140, 'macaroni penne spaghetti'],
  ['Instant noodles (dry)', 430, 8.5, 61, 16, '1 packet', 70, 'maggi ramen'],
  ['Quinoa, cooked', 120, 4.4, 21.3, 1.9, '1 cup', 185, ''],
  ['Dalia (broken wheat), cooked', 85, 3, 17, 0.5, '1 bowl', 200, 'daliya lapsi'],

  // Dal & legumes
  ['Toor dal (tadka)', 116, 6.8, 16, 3, '1 katori', 150, 'arhar dal tadka'],
  ['Moong dal', 110, 7, 15, 2.5, '1 katori', 150, 'mung dal yellow'],
  ['Masoor dal', 116, 9, 20, 0.4, '1 katori', 150, 'lentil red dal'],
  ['Chana dal', 135, 8, 20, 2.5, '1 katori', 150, 'bengal gram dal'],
  ['Dal makhani', 150, 6, 14, 8, '1 katori', 150, 'kaali dal'],
  ['Rajma curry', 140, 6.5, 18, 4.5, '1 katori', 150, 'kidney beans rajmah'],
  ['Chole / chana masala', 160, 7, 20, 6, '1 katori', 150, 'chickpea curry chhole'],
  ['Chickpeas, boiled', 164, 8.9, 27.4, 2.6, '1 cup', 160, 'kabuli chana garbanzo'],
  ['Black chana, boiled', 140, 8, 22, 2, '1 cup', 160, 'kala chana'],
  ['Moong sprouts', 30, 3, 6, 0.2, '1 cup', 100, 'sprouts'],
  ['Kadhi', 95, 3, 8, 5.5, '1 katori', 150, 'kadi pakora'],

  // Paneer, dairy & eggs
  ['Paneer', 265, 18.3, 1.2, 20.8, '50 g', 50, 'cottage cheese'],
  ['Paneer butter masala', 220, 8, 8, 18, '1 katori', 150, 'paneer makhani'],
  ['Palak paneer', 150, 7, 5, 11, '1 katori', 150, 'saag paneer spinach'],
  ['Kadai paneer', 190, 9, 7, 14, '1 katori', 150, 'karahi paneer'],
  ['Paneer bhurji', 230, 13, 5, 18, '1 katori', 120, ''],
  ['Paneer tikka', 220, 15, 6, 15, '6 pieces', 150, ''],
  ['Milk, toned', 59, 3.2, 4.8, 3, '1 glass', 250, 'doodh'],
  ['Milk, full cream', 84, 3.2, 4.8, 5.8, '1 glass', 250, 'doodh whole milk'],
  ['Milk, skimmed', 35, 3.4, 5, 0.1, '1 glass', 250, 'doodh skim'],
  ['Curd / dahi', 61, 3.5, 4.7, 3.3, '1 katori', 150, 'yogurt yoghurt'],
  ['Greek yogurt, plain', 59, 10.2, 3.6, 0.4, '1 cup', 150, 'hung curd'],
  ['Buttermilk / chaas', 20, 1.3, 2, 0.7, '1 glass', 250, 'chhaas mattha'],
  ['Sweet lassi', 95, 3, 15, 2.5, '1 glass', 250, ''],
  ['Raita', 70, 3, 6, 3.5, '1 katori', 100, ''],
  ['Cheese slice', 300, 18, 6, 23, '1 slice', 20, 'processed cheese'],
  ['Ghee', 900, 0, 0, 99.8, '1 tsp', 5, 'clarified butter'],
  ['Butter', 717, 0.9, 0.1, 81, '1 tsp', 5, 'makhan'],
  ['Egg, boiled', 155, 12.6, 1.1, 10.6, '1 egg', 50, 'anda boiled egg whole'],
  ['Egg white', 52, 10.9, 0.7, 0.2, '1 white', 33, 'anda'],
  ['Omelette', 154, 10.6, 0.6, 11.7, '2-egg omelette', 120, 'omlet anda'],
  ['Egg bhurji', 180, 11, 3, 14, '1 plate', 120, 'scrambled eggs anda'],
  ['Egg curry', 150, 8, 5, 11, '1 katori', 180, 'anda curry'],

  // Meat & fish
  ['Chicken breast, grilled', 165, 31, 0, 3.6, '100 g', 100, 'chicken breast cooked'],
  ['Chicken breast, raw', 120, 22.5, 0, 2.6, '100 g', 100, ''],
  ['Chicken curry', 160, 14, 4, 10, '1 katori', 200, 'murgh'],
  ['Butter chicken', 190, 13, 6, 13, '1 katori', 200, 'murgh makhani'],
  ['Chicken tikka', 150, 22, 3, 5.5, '6 pieces', 150, ''],
  ['Tandoori chicken', 160, 24, 3, 6, '1 leg piece', 150, ''],
  ['Chicken 65', 240, 18, 10, 14, '1 plate', 150, ''],
  ['Mutton curry', 200, 15, 4, 14, '1 katori', 200, 'lamb goat gosht'],
  ['Keema', 210, 16, 5, 14, '1 katori', 150, 'kheema mince'],
  ['Fish curry', 120, 13, 4, 6, '1 katori', 200, 'machli'],
  ['Fish fry', 210, 20, 8, 11, '1 piece', 100, 'machli fried'],
  ['Prawns, cooked', 99, 24, 0.2, 0.3, '100 g', 100, 'shrimp jhinga'],
  ['Tuna, canned in water', 116, 25.5, 0, 0.8, '1 can', 120, ''],

  // Vegetables & curries
  ['Aloo sabzi', 115, 2, 15, 5.5, '1 katori', 150, 'potato curry'],
  ['Aloo gobi', 95, 2.5, 10, 5, '1 katori', 150, 'cauliflower potato'],
  ['Bhindi fry', 110, 2.5, 9, 7, '1 katori', 120, 'okra ladyfinger'],
  ['Mixed veg curry', 90, 2.5, 9, 5, '1 katori', 150, 'sabzi'],
  ['Baingan bharta', 90, 2, 8, 6, '1 katori', 150, 'brinjal eggplant'],
  ['Lauki sabzi', 60, 1.2, 6, 3.5, '1 katori', 150, 'bottle gourd'],
  ['Cabbage sabzi', 70, 1.5, 7, 4, '1 katori', 150, 'patta gobi'],
  ['Green salad', 20, 1, 4, 0.2, '1 bowl', 100, 'cucumber tomato onion'],
  ['Potato, boiled', 87, 1.9, 20, 0.1, '1 medium', 150, 'aloo'],
  ['Sweet potato, boiled', 76, 1.4, 17.7, 0.1, '1 medium', 130, 'shakarkandi'],
  ['Broccoli', 34, 2.8, 6.6, 0.4, '1 cup', 90, ''],
  ['Spinach, raw', 23, 2.9, 3.6, 0.4, '1 cup', 30, 'palak'],
  ['Cucumber', 15, 0.7, 3.6, 0.1, '1 medium', 200, 'kheera kakdi'],
  ['Tomato', 18, 0.9, 3.9, 0.2, '1 medium', 120, 'tamatar'],
  ['Carrot', 41, 0.9, 9.6, 0.2, '1 medium', 60, 'gajar'],
  ['Onion', 40, 1.1, 9.3, 0.1, '1 medium', 110, 'pyaz'],
  ['Sweet corn, boiled', 96, 3.4, 21, 1.5, '1 cup', 150, 'bhutta makka'],
  ['Tofu, firm', 144, 17.3, 2.8, 8.7, '100 g', 100, 'soy'],
  ['Soya chunks, dry', 345, 52, 33, 0.5, '30 g', 30, 'nutrela soy chunks'],

  // Snacks & street food
  ['Samosa', 290, 5, 32, 16, '1 samosa', 80, ''],
  ['Onion pakora', 280, 7, 28, 16, '1 plate', 100, 'bhajiya pakoda bhaji'],
  ['Dhokla', 160, 6, 25, 4, '1 piece', 30, 'khaman'],
  ['Kachori', 410, 8, 40, 24, '1 kachori', 60, ''],
  ['Pav bhaji', 160, 4, 22, 6.5, '1 plate', 300, ''],
  ['Vada pav', 215, 5, 30, 8.5, '1 vada pav', 140, 'wada pav'],
  ['Bhel puri', 170, 4, 28, 5, '1 plate', 150, 'bhelpuri'],
  ['Pani puri', 170, 3, 28, 5, '6 pieces', 120, 'golgappa puchka'],
  ['Aloo tikki', 200, 3, 25, 10, '1 tikki', 60, 'potato patty'],
  ['Namkeen / bhujia', 550, 12, 45, 36, '1 handful', 30, 'mixture'],
  ['Marie biscuit', 440, 7, 76, 12, '1 biscuit', 7, 'biscuits'],
  ['Digestive biscuit', 480, 7, 64, 21, '1 biscuit', 15, 'biscuits'],
  ['Potato chips', 536, 7, 53, 34, '1 small pack', 30, 'wafers crisps lays'],
  ['Popcorn, plain', 387, 13, 78, 4.5, '1 cup', 10, ''],
  ['Peanuts, roasted', 585, 25, 21, 50, '1 handful', 30, 'groundnut moongphali'],
  ['Almonds', 579, 21, 22, 50, '10 almonds', 12, 'badam'],
  ['Cashews', 553, 18, 30, 44, '10 cashews', 15, 'kaju'],
  ['Walnuts', 654, 15, 14, 65, '4 halves', 15, 'akhrot'],
  ['Peanut butter', 588, 25, 20, 50, '1 tbsp', 16, ''],
  ['Roasted makhana', 350, 9.7, 77, 0.5, '1 bowl', 30, 'fox nuts lotus seeds'],
  ['Dark chocolate (70%)', 598, 7.8, 46, 43, '2 squares', 20, ''],
  ['Milk chocolate', 535, 7.7, 59, 30, '1 bar', 40, 'dairy milk'],

  // Sweets
  ['Gulab jamun', 320, 4, 50, 12, '1 piece', 40, ''],
  ['Rasgulla', 186, 4, 38, 1.7, '1 piece', 50, 'rosogolla'],
  ['Jalebi', 400, 2, 60, 17, '1 piece', 25, ''],
  ['Kheer', 140, 4, 20, 5, '1 katori', 150, 'payasam rice pudding'],
  ['Besan ladoo', 480, 9, 52, 27, '1 ladoo', 40, 'laddu'],
  ['Ice cream, vanilla', 207, 3.5, 24, 11, '1 scoop', 66, ''],

  // Fruit
  ['Banana', 89, 1.1, 22.8, 0.3, '1 medium', 118, 'kela'],
  ['Apple', 52, 0.3, 13.8, 0.2, '1 medium', 182, 'seb'],
  ['Mango', 60, 0.8, 15, 0.4, '1 cup', 165, 'aam'],
  ['Orange', 47, 0.9, 11.8, 0.1, '1 medium', 130, 'santra'],
  ['Papaya', 43, 0.5, 10.8, 0.3, '1 cup', 145, 'papita'],
  ['Watermelon', 30, 0.6, 7.6, 0.2, '1 cup', 150, 'tarbooz'],
  ['Grapes', 69, 0.7, 18, 0.2, '1 cup', 150, 'angoor'],
  ['Guava', 68, 2.6, 14.3, 1, '1 medium', 100, 'amrood'],
  ['Pomegranate', 83, 1.7, 18.7, 1.2, '1 cup', 175, 'anar'],
  ['Pineapple', 50, 0.5, 13.1, 0.1, '1 cup', 165, 'ananas'],
  ['Chikoo', 83, 0.4, 20, 1.1, '1 medium', 100, 'sapota'],
  ['Dates', 282, 2.5, 75, 0.4, '1 date', 10, 'khajoor'],
  ['Raisins', 299, 3.1, 79, 0.5, '1 tbsp', 10, 'kishmish'],
  ['Strawberries', 32, 0.7, 7.7, 0.3, '1 cup', 150, ''],
  ['Avocado', 160, 2, 8.5, 14.7, '1/2 avocado', 100, ''],

  // Drinks & extras
  ['Tea with milk and sugar', 45, 1.3, 6.5, 1.4, '1 cup', 150, 'chai'],
  ['Coffee with milk and sugar', 45, 1.5, 6, 1.5, '1 cup', 150, 'filter coffee'],
  ['Black coffee', 2, 0.3, 0, 0, '1 cup', 150, 'americano'],
  ['Cola', 42, 0, 10.6, 0, '1 can', 330, 'coke pepsi soft drink'],
  ['Orange juice', 45, 0.7, 10.4, 0.2, '1 glass', 250, 'juice'],
  ['Coconut water', 19, 0.7, 3.7, 0.2, '1 glass', 250, 'nariyal pani'],
  ['Whey protein (any brand, powder)', 400, 78, 8, 6, '1 scoop', 30, 'protein shake'],
  // Whey & protein brands sold in India, from their packs (per 100 g; one scoop as the serving).
  // Flavours differ a little — "Edit macros" on the food saves the exact numbers from your pack.
  ['Optimum Nutrition Gold Standard 100% Whey', 395, 79, 10, 5, '1 scoop', 30.4, 'on gold standard whey protein supplement'],
  ['Optimum Nutrition Platinum Hydrowhey', 355, 76, 5, 3, '1 scoop', 39.5, 'on hydro whey isolate protein supplement'],
  ['Optimum Nutrition Serious Mass', 370, 15, 76, 1.5, '1 scoop', 167, 'on mass gainer weight gainer'],
  ['MuscleBlaze Raw Whey Protein (unflavoured)', 395, 80, 6, 6, '1 scoop', 30, 'mb muscle blaze whey protein concentrate supplement'],
  ['MuscleBlaze Biozyme Performance Whey', 385, 62, 18, 6.5, '1 scoop', 40, 'mb muscle blaze biozyme whey protein supplement'],
  ['MuscleBlaze Whey Gold Isolate', 375, 76, 7, 3.5, '1 scoop', 33, 'mb muscle blaze isolate whey protein supplement'],
  ['MuscleBlaze Mass Gainer XXL', 385, 15, 76, 2.5, '1 serving', 75, 'mb muscle blaze weight gainer'],
  ['AS-IT-IS Whey Protein 80% (unflavoured)', 395, 80, 6, 6, '1 scoop', 30, 'asitis as it is whey protein concentrate supplement'],
  ['AS-IT-IS ATOM Whey Protein', 380, 72, 10, 5.5, '1 scoop', 34, 'asitis as it is atom whey protein supplement'],
  ['Avvatar Whey Protein', 390, 75, 10, 5, '1 scoop', 32, 'avatar whey protein supplement'],
  ['Nakpro Perform Whey Protein', 385, 72, 12, 5, '1 scoop', 33, 'nakpro whey protein concentrate supplement'],
  ['Nutrabay Pure 100% Whey', 390, 78, 7, 5.5, '1 scoop', 30, 'nutrabay whey protein supplement'],
  ['Big Muscles Nutrition Premium Gold Whey', 385, 73, 11, 5.5, '1 scoop', 33, 'bigmuscles big muscles whey protein supplement'],
  ['GNC Pro Performance 100% Whey', 390, 73, 10, 6, '1 scoop', 33, 'gnc whey protein supplement'],
  ['Ultimate Nutrition Prostar 100% Whey', 400, 83, 3, 5, '1 scoop', 30, 'un ultimate nutrition prostar whey protein supplement'],
  ['Dymatize ISO100 Hydrolyzed Whey Isolate', 365, 83, 3, 1.5, '1 scoop', 30, 'dymatize iso 100 isolate whey protein supplement'],
  ['Isopure Zero Carb Whey Isolate', 355, 81, 0, 1.5, '1 scoop', 31, 'isopure isolate whey protein supplement'],
  ['MyProtein Impact Whey Protein', 410, 82, 6, 7.5, '1 scoop', 25, 'my protein myprotein impact whey supplement'],
  ['Labrada 100% Whey Protein', 395, 73, 12, 6, '1 scoop', 33, 'labrada whey protein supplement'],
  ['Wellcore Pure Whey Protein', 390, 78, 7, 5.5, '1 scoop', 30, 'wellcore whey protein supplement'],
  ['Amway Nutrilite All Plant Protein', 360, 80, 4, 2.5, '1 scoop', 10, 'nutrilite plant protein powder soy supplement'],
  ['OZiva Protein & Herbs (women)', 375, 63, 18, 5, '1 scoop', 32, 'oziva plant protein supplement women'],
  ['Plix Plant Protein', 380, 72, 12, 5, '1 scoop', 33, 'plix plant protein powder vegan supplement'],
  ['Yoga Bar Protein Bar (20 g protein)', 380, 33, 40, 12, '1 bar', 60, 'yogabar protein bar'],
  ['RiteBite Max Protein Bar', 380, 33, 38, 12, '1 bar', 60, 'ritebite max protein bar'],
  ['Amul High Protein Buttermilk', 30, 4, 2.2, 0.5, '1 pack', 200, 'amul protein chaas'],
  ['Amul High Protein Milk Shake', 82, 8.5, 9, 1.5, '1 bottle', 200, 'amul protein shake milkshake'],
  ['Amul High Protein Paneer', 245, 25, 4, 14, '50 g', 50, 'amul paneer protein'],
  ['Sugar', 387, 0, 100, 0, '1 tsp', 4, 'cheeni'],
  ['Honey', 304, 0.3, 82.4, 0, '1 tbsp', 21, 'shahad'],
  ['Cooking oil', 884, 0, 0, 100, '1 tsp', 5, 'tel refined mustard olive'],

  // Fast food
  ['Cheese pizza', 266, 11, 33, 10, '1 slice', 107, ''],
  ['Veg burger', 240, 7, 32, 9, '1 burger', 150, ''],
  ['French fries', 312, 3.4, 41, 15, '1 medium', 117, 'fries'],
  ['Veg sandwich', 200, 6, 28, 7, '1 sandwich', 150, 'grilled sandwich'],
  ['Veg momos, steamed', 135, 4, 22, 3.5, '6 pieces', 180, 'dumplings'],
  ['Chicken momos, steamed', 160, 9, 18, 5.5, '6 pieces', 180, 'dumplings'],
  ['Veg fried rice', 165, 3.5, 28, 4.5, '1 plate', 250, 'chinese'],
  ['Veg hakka noodles', 170, 4, 26, 5.5, '1 plate', 250, 'chowmein chinese'],
];

import { INDB_ROWS } from './foodDatabaseIndb';

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

const toFood = (prefix, source) => ([name, calories, protein, carbs, fat, servingLabel, servingGrams, words]) => ({
  id: `${prefix}_${slug(name)}`,
  foodId: `${prefix}_${slug(name)}`,
  name,
  foodName: name,
  calories,
  protein,
  carbs,
  fat,
  serving: { label: servingLabel, grams: servingGrams },
  source,
  _search: `${name} ${words}`.toLowerCase(),
});

/** Hand-checked everyday foods first, then ~870 Indian recipes from INDB. */
export const FOOD_DB = [
  ...ROWS.map(toFood('ff', 'fitsera')),
  ...INDB_ROWS.map(toFood('indb', 'indb')),
];

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').trim();

/** Ranked matches from the bundled list. */
export function searchFoodDb(query, limit = 12) {
  const q = norm(query);
  if (!q) return [];
  const terms = q.split(/\s+/);
  const scored = [];
  for (const f of FOOD_DB) {
    const hay = f._search;
    if (!terms.every((t) => hay.includes(t))) continue;
    const name = f.name.toLowerCase();
    let score = 0;
    if (name === q) score += 100;
    if (name.startsWith(q)) score += 50;
    if (hay.split(/[\s/(),]+/).some((w) => w.startsWith(terms[0]))) score += 20;
    score -= name.length / 50; // prefer the simpler, shorter item
    if (f.source === 'fitsera') score += 8; // hand-checked values win ties
    scored.push([score, f]);
  }
  return scored
    .sort((a, b) => b[0] - a[0])
    .slice(0, limit)
    .map(([, f]) => f);
}
