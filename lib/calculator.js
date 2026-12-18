const cfg = require('./config');

const round2 = (n) => Math.round(n * 100) / 100;

function instancesForHour(rps, capacityRps) {
  const effectiveCap = capacityRps * cfg.TARGET_UTILISATION;
  return Math.max(cfg.MIN_INSTANCES, Math.ceil(rps / effectiveCap));
}

function validateInput(body) {
  const users = Number(body.users);
  const storageGb = Number(body.storageGb);
  const dataOutGb = Number(body.dataOutGb);
  const vmSize = body.vmSize || 'medium';
  const traffic = Array.isArray(body.traffic) ? body.traffic.map(Number) : null;

  if (!Number.isFinite(users) || users < 1 || users > 10000000)
    throw new Error('Users must be a number between 1 and 10,000,000.');
  if (!Number.isFinite(storageGb) || storageGb < 0)
    throw new Error('Storage GB must be 0 or greater.');
  if (!Number.isFinite(dataOutGb) || dataOutGb < 0)
    throw new Error('Data transfer out GB must be 0 or greater.');
  if (!cfg.IAAS_VMS[vmSize])
    throw new Error('vmSize must be "small", "medium", or "large".');
  if (!traffic || traffic.length !== 24 || traffic.some((v) => !Number.isFinite(v) || v < 0))
    throw new Error('Traffic must be an array of exactly 24 non-negative numbers (req/s).');

  return {
    users,
    storageGb,
    dataOutGb,
    osControl: Boolean(body.osControl),
    dataOnCampus: Boolean(body.dataOnCampus),
    sharedOrg: Boolean(body.sharedOrg),
    vmSize,
    traffic
  };
}

function evaluateWorkload(rawInput) {
  const input = validateInput(rawInput);
  const vm = cfg.IAAS_VMS[input.vmSize];
  const peakRps = Math.max(...input.traffic);
  const avgRps = input.traffic.reduce((a, b) => a + b, 0) / 24;
  const peakToAvg = avgRps > 0 ? peakRps / avgRps : 1;

  // Common cloud add-ons
  const storageCost = round2(input.storageGb * cfg.STORAGE_PER_GB_MONTH);
  const transferCost = round2(input.dataOutGb * cfg.TRANSFER_OUT_PER_GB);

  // 1. Elasticity simulation for selected IaaS VM
  const needed = input.traffic.map((rps) => instancesForHour(rps, vm.capacityRps));
  const fixedInstances = Math.max(...needed);

  // Scale-up delay: new instances requested at hour h serve traffic from hour h + delay
  const delay = Math.max(0, Math.floor(cfg.SCALE_UP_DELAY_HOURS));
  const running = needed.map((n, h) => {
    if (delay === 0 || h === 0) return n;
    const prevIdx = Math.max(0, h - delay);
    return Math.min(n, needed[prevIdx]);
  });

  const slaBreachHours = [];
  for (let h = 0; h < 24; h++) {
    if (running[h] < needed[h]) slaBreachHours.push(h);
  }

  const dailyElasticHrs = needed.reduce((a, b) => a + b, 0);
  const dailyFixedHrs = fixedInstances * 24;
  const overProvisionWastePct = round2(((dailyFixedHrs - dailyElasticHrs) / dailyFixedHrs) * 100);

  const onDemandCompute = round2(dailyElasticHrs * cfg.DAYS_PER_MONTH * vm.hourlyRate);
  const fixedOnDemandCompute = round2(fixedInstances * cfg.HOURS_PER_MONTH * vm.hourlyRate);
  const moneySavedByScaling = round2(fixedOnDemandCompute - onDemandCompute);

  // 2. Reserved IaaS (40% off, 720 hours/month for peak capacity)
  const reservedRate = vm.hourlyRate * (1 - cfg.RESERVED_DISCOUNT);
  const reservedCompute = round2(fixedInstances * cfg.HOURS_PER_MONTH * reservedRate);

  // 3. BONUS: Mixed IaaS Plan (Reserved base + On-Demand peaks)
  let bestMixed = null;
  for (let r = 0; r <= fixedInstances; r++) {
    const baseCompute = r * cfg.HOURS_PER_MONTH * reservedRate;
    const burstHrsDaily = needed.reduce((sum, n) => sum + Math.max(0, n - r), 0);
    const burstCompute = burstHrsDaily * cfg.DAYS_PER_MONTH * vm.hourlyRate;
    const compute = round2(baseCompute + burstCompute);
    if (!bestMixed || compute < bestMixed.compute) {
      bestMixed = {
        reservedInstances: r,
        maxOnDemandBurst: Math.max(0, fixedInstances - r),
        compute,
        storage: storageCost,
        transfer: transferCost,
        total: round2(compute + storageCost + transferCost)
      };
    }
  }

  // 4. PaaS cost
  const paasNeeded = input.traffic.map((rps) => instancesForHour(rps, cfg.PAAS.capacityRps));
  const paasCompute = round2(paasNeeded.reduce((a, b) => a + b, 0) * cfg.DAYS_PER_MONTH * cfg.PAAS.hourlyRate);

  // 5. SaaS cost
  const saasCompute = round2(input.users * cfg.SAAS_PER_USER_MONTH);

  // 6. On-Premise cost (amortized over 36 months + ₹3,000/month upkeep per server)
  const onPremServers = instancesForHour(peakRps, cfg.ON_PREM.capacityRps);
  const onPremUpfront = onPremServers * cfg.ON_PREM.hardwareOneTime;
  const onPremMonthlyUpkeep = onPremServers * cfg.ON_PREM.monthlyPowerUpkeep;
  const onPremCompute = round2((onPremUpfront / cfg.ON_PREM.amortizeMonths) + onPremMonthlyUpkeep);

  const costs = {
    onDemandIaas: { label: `On-Demand IaaS (${input.vmSize})`, compute: onDemandCompute, storage: storageCost, transfer: transferCost, total: round2(onDemandCompute + storageCost + transferCost) },
    reservedIaas: { label: `Reserved IaaS (${input.vmSize})`,  compute: reservedCompute, storage: storageCost, transfer: transferCost, total: round2(reservedCompute + storageCost + transferCost) },
    mixedIaas:    { label: `Mixed IaaS (${bestMixed.reservedInstances} Res + Burst)`, ...bestMixed },
    paas:         { label: 'PaaS App Instances', compute: paasCompute, storage: storageCost, transfer: transferCost, total: round2(paasCompute + storageCost + transferCost) },
    saas:         { label: 'SaaS Subscription',  compute: saasCompute, storage: 0, transfer: 0, total: saasCompute },
    onPremise:    { label: `On-Premise (${onPremServers} server${onPremServers > 1 ? 's' : ''})`, compute: onPremCompute, storage: 0, transfer: 0, total: onPremCompute, servers: onPremServers, upfront: onPremUpfront, monthlyUpkeep: onPremMonthlyUpkeep }
  };

  // 7. Recommendation Engine (rules also documented on "How We Decide" page)
  let deploymentModel = 'Public Cloud';
  let deploymentReason = 'Data does not need to stay on campus, so Public Cloud gives pay-as-you-go elasticity with zero hardware cost.';
  if (input.dataOnCampus && (peakToAvg >= 2.5 || peakRps > cfg.ON_PREM.capacityRps * cfg.TARGET_UTILISATION)) {
    deploymentModel = 'Hybrid Cloud';
    deploymentReason = `Data must stay on campus, while traffic spikes (${round2(peakToAvg)}x peak-to-average) make bursting peak load to Public Cloud more cost-effective than over-buying campus servers.`;
  } else if (input.dataOnCampus) {
    deploymentModel = 'Private Cloud';
    deploymentReason = 'Data residency requires keeping all data on campus, and steady traffic fits comfortably on local private servers.';
  } else if (input.sharedOrg) {
    deploymentModel = 'Community Cloud';
    deploymentReason = 'Workload is shared across partner colleges/startups with common policies, making a shared Community Cloud ideal.';
  }

  let serviceModel = 'PaaS';
  let serviceReason = 'No OS-level control is required, so PaaS eliminates OS patching and server administration while scaling automatically per instance.';
  const cheapestIaas = Math.min(costs.onDemandIaas.total, costs.reservedIaas.total, costs.mixedIaas.total);
  if (input.osControl) {
    serviceModel = 'IaaS';
    serviceReason = 'OS-level control is required (custom kernel, packages, or runtime), which only IaaS provides. ' +
      (costs.mixedIaas.total <= costs.onDemandIaas.total && costs.mixedIaas.total <= costs.reservedIaas.total
        ? `The Mixed IaaS plan (${bestMixed.reservedInstances} reserved + on-demand burst) is cheapest at ₹${costs.mixedIaas.total}/mo.`
        : `On-Demand IaaS is ₹${costs.onDemandIaas.total}/mo vs Reserved ₹${costs.reservedIaas.total}/mo.`);
  } else if (costs.saas.total <= costs.paas.total && costs.saas.total <= cheapestIaas) {
    serviceModel = 'SaaS';
    serviceReason = `No OS control is needed and SaaS (₹${costs.saas.total}/mo for ${input.users} users) is the lowest-cost option with zero maintenance.`;
  } else if (cheapestIaas < costs.paas.total * 0.85) {
    serviceModel = 'IaaS';
    serviceReason = `Although OS control is not mandatory, IaaS saves over 15% compared to PaaS (₹${cheapestIaas}/mo vs ₹${costs.paas.total}/mo).`;
  }

  // 8. BONUS: Break-Even Chart (On-Premise vs cheapest Cloud over 48 months)
  const cheapestCloudMonthly = Math.min(costs.onDemandIaas.total, costs.reservedIaas.total, costs.mixedIaas.total, costs.paas.total);
  const breakEvenMonths = [];
  let breakEvenMonth = null;
  for (let m = 1; m <= 48; m++) {
    const cloudCum = round2(m * cheapestCloudMonthly);
    const onPremCum = round2(onPremUpfront + m * onPremMonthlyUpkeep);
    if (breakEvenMonth === null && onPremCum <= cloudCum) breakEvenMonth = m;
    breakEvenMonths.push({ month: m, cloudCum, onPremCum });
  }

  return {
    input,
    summary: { peakRps, avgRps: round2(avgRps), peakToAvg: round2(peakToAvg), vmName: vm.name },
    recommendation: { serviceModel, serviceReason, deploymentModel, deploymentReason },
    costs,
    elasticity: {
      hours: Array.from({ length: 24 }, (_, h) => h),
      needed,
      running,
      fixedInstances,
      overProvisionWastePct,
      moneySavedByScaling,
      slaBreachHours
    },
    mixedPlan: bestMixed,
    breakEven: {
      cheapestCloudMonthly,
      breakEvenMonth,
      series: breakEvenMonths
    }
  };
}

module.exports = { evaluateWorkload };
