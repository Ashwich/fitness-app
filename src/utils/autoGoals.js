/**
 * Derive nutrition, water, and step goals from personal + physical + fitness inputs.
 */

export function calculateBmi(weightKg, heightCm) {
  if (!weightKg || !heightCm || heightCm <= 0) return null;
  const m = heightCm / 100;
  return weightKg / (m * m);
}

export function bmiCategory(bmi) {
  if (bmi == null) return null;
  if (bmi < 18.5) return 'Underweight';
  if (bmi < 25) return 'Healthy';
  if (bmi < 30) return 'Overweight';
  return 'Obese';
}

export function calculateBMR(weightKg, heightCm, age, gender) {
  if (!weightKg || !heightCm || !age || !gender) return null;
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  const g = String(gender).toLowerCase();
  return g === 'male' ? Math.round(base + 5) : Math.round(base - 161);
}

const ACTIVITY_MULTIPLIERS = {
  sedentary: 1.2,
  lightly_active: 1.375,
  moderately_active: 1.55,
  very_active: 1.725,
  extremely_active: 1.9,
};

export function calculateTDEE(bmr, activityLevel) {
  if (!bmr) return null;
  return Math.round(bmr * (ACTIVITY_MULTIPLIERS[activityLevel] || 1.2));
}

/**
 * Per goal: calorie change as a share of TDEE (capped in kcal), protein per kg of body
 * weight, and the share of calories from fat. Carbs fill the rest. Calorie changes follow
 * the usual evidence-based ranges (≈0.5–1 % body weight a week for fat loss, a small
 * 5–10 % surplus for lean muscle gain); protein 1.6–2.2 g/kg, highest when cutting.
 */
export const GOAL_ENGINE = {
  weight_loss: { pct: -0.2, cap: 750, proteinPerKg: 2.0, fatPct: 0.27 },
  get_lean: { pct: -0.12, cap: 400, proteinPerKg: 2.2, fatPct: 0.27 },
  recomp: { pct: -0.05, cap: 150, proteinPerKg: 2.2, fatPct: 0.27 },
  maintenance: { pct: 0, cap: 0, proteinPerKg: 1.6, fatPct: 0.3 },
  performance: { pct: 0.05, cap: 250, proteinPerKg: 1.6, fatPct: 0.25 },
  muscle_gain: { pct: 0.08, cap: 300, proteinPerKg: 2.0, fatPct: 0.25 },
  weight_gain: { pct: 0.15, cap: 500, proteinPerKg: 1.8, fatPct: 0.28 },
};

/**
 * Body weight used for protein: for higher BMIs, the weight at BMI 25 (protein needs follow
 * lean mass, not total weight — 2 g/kg at 110 kg would be far too much).
 */
function proteinWeight(weightKg, heightCm) {
  const w = Number(weightKg) || 0;
  const h = Number(heightCm) || 0;
  if (!w) return 0;
  if (!h) return w;
  const atBmi25 = 25 * (h / 100) ** 2;
  return Math.min(w, Math.max(atBmi25, w * 0.8));
}

export function calculateMacros(tdee, primaryGoal, weightKg, heightCm, gender) {
  if (!tdee) return null;
  const g = GOAL_ENGINE[primaryGoal] || GOAL_ENGINE.maintenance;
  const change = Math.max(-g.cap, Math.min(g.cap, Math.round(tdee * g.pct)));
  const floor = String(gender).toLowerCase() === 'male' ? 1500 : 1200;
  const dailyCalories = Math.max(floor, Math.round((tdee + change) / 10) * 10);

  const pw = proteinWeight(weightKg, heightCm);
  // Without a weight, fall back to 25 % of calories from protein.
  let protein = pw ? Math.round(pw * g.proteinPerKg) : Math.round((dailyCalories * 0.25) / 4);
  protein = Math.min(protein, Math.round((dailyCalories * 0.4) / 4)); // never more than 40 % of calories
  let fat = Math.round((dailyCalories * g.fatPct) / 9);
  if (pw) fat = Math.max(fat, Math.round(pw * 0.6)); // enough fat for hormones
  const carbs = Math.max(0, Math.round((dailyCalories - protein * 4 - fat * 9) / 4));
  return { dailyCalories, protein, carbs, fat, change };
}

/** Water goal in liters */
export function calculateWaterGoalLiters(weightKg, activityLevel, primaryGoal) {
  let liters = Math.max(2.0, (Number(weightKg) || 70) * 0.033);
  if (activityLevel === 'very_active' || activityLevel === 'extremely_active') {
    liters += 0.5;
  } else if (activityLevel === 'moderately_active') {
    liters += 0.3;
  }
  if (primaryGoal === 'muscle_gain' || primaryGoal === 'performance') liters += 0.3;
  return Math.round(liters * 10) / 10;
}

export function calculateStepGoal(activityLevel, bmi, primaryGoal) {
  const base = {
    sedentary: 6000,
    lightly_active: 8000,
    moderately_active: 10000,
    very_active: 12000,
    extremely_active: 14000,
  };
  let steps = base[activityLevel] || 8000;
  if (bmi != null && bmi >= 25 && (primaryGoal === 'weight_loss' || primaryGoal === 'get_lean')) {
    steps += 1000;
  }
  return steps;
}

/**
 * Full auto-goals bundle from onboarding params.
 */
export function computeAutoGoals({ personalInfo = {}, physicalInfo = {}, fitnessGoals = {} }) {
  const weightKg = Number(physicalInfo.weightKg || physicalInfo.weight);
  const heightCm = Number(physicalInfo.heightCm || physicalInfo.height);
  const age = Number(personalInfo.age);
  const gender = personalInfo.gender;
  const activityLevel = fitnessGoals.exerciseLevel || fitnessGoals.activityLevel;
  const primaryGoal = fitnessGoals.primaryGoal;

  const bmi =
    physicalInfo.bmi != null
      ? Number(physicalInfo.bmi)
      : calculateBmi(weightKg, heightCm);
  const bmr = calculateBMR(weightKg, heightCm, age, gender);
  const tdee = calculateTDEE(bmr, activityLevel);
  const calorieGoals = calculateMacros(tdee, primaryGoal, weightKg, heightCm, gender);
  const waterGoalLiters = calculateWaterGoalLiters(weightKg, activityLevel, primaryGoal);
  const stepGoal = calculateStepGoal(activityLevel, bmi, primaryGoal);

  return {
    bmi: bmi != null ? Math.round(bmi * 10) / 10 : null,
    bmiCategory: bmiCategory(bmi),
    bmr,
    tdee,
    calorieGoals,
    waterGoalLiters,
    waterGoalMl: Math.round(waterGoalLiters * 1000),
    stepGoal,
  };
}
