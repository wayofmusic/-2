export const MEMBERSHIP_CONFIG = {
  VIP_YEARLY_PRICE: 299,
  VIP_POINTS_BONUS: 3000,
  RECHARGE_OPTIONS: [
    { productCode: 'points_100', price: 10, points: 100 },
    { productCode: 'points_300', price: 29, points: 300 },
    { productCode: 'points_1200', price: 99, points: 1200 },
  ],

  ANALYSIS_COST_REGULAR: 200,
  ANALYSIS_COST_VIP: 100,

  CHAT_COST_REGULAR: 5,
  CHAT_COST_VIP: 1,

  REGISTRATION_BONUS: 50,
} as const;
