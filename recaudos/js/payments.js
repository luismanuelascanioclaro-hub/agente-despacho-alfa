// payments.js - Core Business Logic for Alfa Transportes Collection

const Payments = {
  RATES: {
    'AUTOMOVIL': 21000,
    'MICROBUS': 24000,
    'COLECTIVO': 24000
  },

  /**
   * Generates the 26-payment calendar for a specific month/year
   */
  generateMonthlyCalendar(year, month) {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const calendar = [];
    let businessDaysCount = 0;

    // 1. Identify all Monday-Saturday days
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(year, month, d);
      const dayOfWeek = date.getDay(); // 0 = Sun, 1 = Mon...
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const isHoliday = DB.HOLIDAYS_2026.includes(dateStr);

      if (dayOfWeek !== 0 && !isHoliday) {
        calendar.push({ d, dateStr, type: 'NORMAL', isRequired: true });
        businessDaysCount++;
      } else {
        calendar.push({ d, dateStr, type: isHoliday ? 'FESTIVO' : 'DOMINGO', isRequired: false });
      }
    }

    // 2. Adjust to reach exactly 26 if needed
    if (businessDaysCount < 26) {
      let needed = 26 - businessDaysCount;
      // Fill using Sundays/Holidays starting from the beginning
      for (let i = 0; i < calendar.length && needed > 0; i++) {
        if (!calendar[i].isRequired) {
          calendar[i].isRequired = true;
          calendar[i].type = 'AJUSTE_CUOTA';
          needed--;
        }
      }
    } else if (businessDaysCount > 26) {
      // If exceeds 26, should we cap? User said "haciendo 26 pagos". 
      // We'll mark the last ones as non-required or just keep 26.
      let extra = businessDaysCount - 26;
      for (let i = calendar.length - 1; i >= 0 && extra > 0; i--) {
        if (calendar[i].isRequired) {
          calendar[i].isRequired = false;
          extra--;
        }
      }
    }

    return calendar;
  },

  getRate(numInterno) {
    if (!numInterno) return 21000;
    const strNum = String(numInterno).trim();
    if (strNum.startsWith('5')) return 24000;
    if (strNum.startsWith('6')) return 21000;
    return 21000; // Default por precaución
  }
};
