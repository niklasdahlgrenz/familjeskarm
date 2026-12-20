// Standardstrukturer och svenska texter för Ekonomi-modulen (ingen personlig data lagras i källkoden).

export const CAT_SV = {
  Housing_Debt: 'Boende & CSN',
  Dining_FoodOut: 'Mat ute, Delivery & Kiosk',
  Shopping_Electronics: 'Elektronik & Shopping',
  Travel: 'Resor',
  Home_Furnishing: 'Hem & Inredning',
  Groceries: 'Matbutik',
  Sports_Fitness: 'Sport & Träning',
  Clothing_Style: 'Kläder & Skor',
  Subscriptions_Digital: 'Digitala Abonnemang',
  P2P_Friends: 'Swish till Vänner',
  Transport: 'Lokaltrafik & Bilpool',
  Bills_Telecom: 'Telekom & Bankavgift',
  P2P_Shared: 'Swish Delat',
  Health_PersonalCare: 'Hälsa & Apotek',
  Entertainment_Gaming: 'Gaming & Bio',
  Other_Uncategorized: 'Övrigt',
  Income: 'Inkomst / Lön',
  Income_Shared: 'Boendedel (Delat)',
  Reimbursement: 'Swish Återbetalning',
  Refund: 'Återbetalning',
  Refunded_Purchase: 'Återbetalat köp',
  Savings_Investing: 'Överföring till Spar/ISK',
  Transfer_In: 'Uttag från Spar/ISK',
};

export const BUDGET_CATS = [
  'Housing_Debt', 'Bills_Telecom', 'Groceries', 'Dining_FoodOut',
  'Subscriptions_Digital', 'Entertainment_Gaming', 'Transport', 'Sports_Fitness',
  'Health_PersonalCare', 'Shopping_Electronics', 'Home_Furnishing', 'Clothing_Style', 'Travel',
];

export const ALL_EDIT_CATS = [
  ...BUDGET_CATS,
  'P2P_Friends', 'P2P_Shared', 'Savings_Investing', 'Income', 'Income_Shared', 'Reimbursement', 'Other_Uncategorized',
];

export const PALETTE = [
  '#4f7cff', '#f59e0b', '#ec4899', '#06b6d4', '#8b5cf6',
  '#10b981', '#14b8a6', '#f43f5e', '#eab308', '#64748b',
];

export const DEFAULT_BUDGET = {
  Housing_Debt: 12000,
  Bills_Telecom: 600,
  Groceries: 2800,
  Dining_FoodOut: 3500,
  Subscriptions_Digital: 600,
  Entertainment_Gaming: 300,
  Transport: 900,
  Sports_Fitness: 800,
  Health_PersonalCare: 500,
  Shopping_Electronics: 1500,
  Home_Furnishing: 1000,
  Clothing_Style: 800,
  Travel: 1200,
};

export const MONTHLY_TASKS = [
  { id: 't1', phase: 'På löning (24–25:e) • ~3 min', title: 'Kolla att lön + delad boendedel kommit in', detail: 'Privatkontot bör nu täcka alla fasta räkningar plus månadens överföring.' },
  { id: 't2', phase: 'På löning (24–25:e) • ~3 min', title: 'Säkerställ täckning för autogiro & räkningar 28–30:e', detail: 'Bolån, BRF-avgift, CSN, el, bredband/mobil, hemförsäkring och bankavgift.' },
  { id: 't3', phase: 'På löning (24–25:e) • ~3 min', title: 'Lämna 15 000 kr bottenplatta på Privatkonto', detail: 'Stoppar onödiga uttag från sparande eller kredit mitt i månaden.' },
  { id: 't4', phase: 'På löning (24–25:e) • ~3 min', title: 'Skicka månadens överskott 1-vägs till rätt hink', detail: 'Prio 1: Släck ev. kredit → Prio 2: 40k buffert → Prio 3: 70% Global Index / 30% spets.' },
  { id: 't5', phase: 'Den 1:a i månaden • ~5 min', title: 'Exportera månadens CSV från bank & mäklare', detail: 'Ladda ner månadens transaktioner som CSV i din webbläsare.' },
  { id: 't6', phase: 'Den 1:a i månaden • ~5 min', title: 'Kör "Månadsguide" (knappen uppe till höger)', detail: 'Importerar nya transaktioner utan dubbletter och räknar ut månadens överföring.' },
  { id: 't7', phase: 'Den 1:a i månaden • ~5 min', title: 'Kolla Budget & Varningar', detail: 'Fånga prishöjningar, abonnemang och småläckor i tid.' },
  { id: 't8', phase: 'Halvvägs (15:e) • ~2 min', title: 'Halvtidskoll: Håller matbudgeten & 0 uttag från ISK?', detail: 'Snabb temperaturkoll så resten av månaden går på autopilot.' },
];

export const DEFAULT_ONEOFF_TASKS = [
  { id: 'o1', due: 'Löpande', sev: 'amber', title: 'Granska aktiva abonnemang och kortdragningar', detail: 'Stäng av oanvända tjänster och kontrollera årsförnyelser.' },
  { id: 'o2', due: 'Årligen', sev: 'green', title: 'Omförhandla bolånerabatt och bredband/mobil', detail: 'Begär amorteringsunderlag i god tid innan ränterabatten löper ut.' },
];

export function emptySnapshot() {
  return {
    as_of_date: new Date().toISOString().slice(0, 10),
    owner: '',
    profile: {
      partner_name: 'Sambo',
      shared_label: 'Delad ekonomi',
      partner_contact: '',
      monthly_net_salary: 30000,
      partner_monthly_share: 5000,
      oneoff_tasks: [],
    },
    cash: {
      swedbank_privatkonto_available: 0,
      swedbank_privatkonto_booked: 0,
      swedbank_esparkonto: 0,
      avanza_savings_est: 0,
    },
    property: {
      name: 'Bostadsrätt',
      default_estimated_value: 2000000,
      brf_fee_monthly: 0,
    },
    loans: {
      mortgage: {
        lender: 'Bolån',
        total: 0,
        list_rate: 0,
        discount: 0,
        net_rate: 0,
        effective_after_tax_rate: 0,
        discount_expires: '',
        monthly_amortization: 0,
        monthly_interest: 0,
        monthly_total: 0,
        tranches: [],
      },
      csn: {
        type: 'Annuitetslån',
        balance: 0,
        rate: 0,
        effective_after_tax_rate: 0,
        monthly_payment: 0,
        annual_fee: 150,
      },
      avanza_margin: {
        account: 'Kreditkonto',
        balance: 0,
        credit_available: 0,
        total_collateral: 0,
        ytd_interest_paid: 0,
      },
    },
    avanza: {
      net_equity: 0,
      securities_value: 0,
      ytd_return_pct: 0,
      unrealized_pnl: 0,
      holdings: [],
    },
    av_stats: {
      buys: 0, small_buys: 0, sells: 0, courtage: 0, fx_est: 0, realized: 0, deposits: 0, withdrawals: 0,
    },
  };
}

export function normalizeSnapshot(raw) {
  const base = emptySnapshot();
  if (!raw || typeof raw !== 'object') return base;
  return {
    ...base,
    ...raw,
    profile: {
      ...base.profile,
      ...(raw.profile || {}),
      oneoff_tasks: Array.isArray(raw.profile?.oneoff_tasks) ? raw.profile.oneoff_tasks : [],
    },
    cash: { ...base.cash, ...(raw.cash || {}) },
    property: { ...base.property, ...(raw.property || {}) },
    loans: {
      mortgage: { ...base.loans.mortgage, ...(raw.loans?.mortgage || {}) },
      csn: { ...base.loans.csn, ...(raw.loans?.csn || {}) },
      avanza_margin: { ...base.loans.avanza_margin, ...(raw.loans?.avanza_margin || {}) },
    },
    avanza: {
      ...base.avanza,
      ...(raw.avanza || {}),
      holdings: Array.isArray(raw.avanza?.holdings) ? raw.avanza.holdings : [],
    },
    av_stats: { ...base.av_stats, ...(raw.av_stats || {}) },
  };
}
