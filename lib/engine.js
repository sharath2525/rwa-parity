function marketSessionContext(group, now = new Date()) {
  const assetType = String(group?.asset_type || '').toLowerCase();
  const market = String(group?.tradfi_market || '').toUpperCase();
  let profile = null;
  if (/NASDAQ|NYSE/.test(market)) {
    profile = { label: 'US cash equities', timezone: 'America/New_York', open: 9 * 60 + 30, close: 16 * 60 };
  } else if (['government_security', 'bond', 'treasury', 'fixed_income'].includes(assetType) || /TREASURY|BOND|RATES/.test(market)) {
    profile = { label: 'US rates context', timezone: 'America/New_York', open: 8 * 60, close: 17 * 60 };
  }
  if (!profile) {
    const time = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
    return {
      label: assetType === 'commodity' ? 'Underlying commodity context' : 'Underlying session context',
      state: 'CONTEXT_ONLY',
      timezone: 'UTC',
      local_time: time,
      note: 'CMC-linked tokens trade continuously; the underlying-market context is not a quote-validity gate.'
    };
  }
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: profile.timezone, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now);
  const weekday = parts.find((part) => part.type === 'weekday')?.value || '';
  const hour = Number(parts.find((part) => part.type === 'hour')?.value || 0) % 24;
  const minute = Number(parts.find((part) => part.type === 'minute')?.value || 0);
  const minutes = hour * 60 + minute;
  const localTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const weekend = weekday === 'Sat' || weekday === 'Sun';
  const state = weekend ? 'WEEKEND' : minutes < profile.open ? 'PRE_OPEN' : minutes < profile.close ? 'OPEN' : 'CLOSED';
  return {
    label: profile.label,
    state,
    timezone: profile.timezone,
    local_time: localTime,
    note: 'CMC-linked token quotes can continue outside this underlying-market context; this label is informational only; holidays and early closes are not modeled.'
  };
}


module.exports = { ...require('./analysis'), ...require('./evidence'), marketSessionContext };
