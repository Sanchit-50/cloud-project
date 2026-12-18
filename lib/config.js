module.exports = {
  // System parameters (Page 1)
  TARGET_UTILISATION: 0.70,   // 70% per instance
  MIN_INSTANCES: 1,           // At least 1 instance every hour
  SCALE_UP_DELAY_HOURS: 1,    // New instance serves traffic from next hour
  DAYS_PER_MONTH: 30,
  HOURS_PER_MONTH: 720,       // 30 * 24

  // ABES Cloud rate card (all prices in INR)
  IAAS_VMS: {
    small:  { name: 'IaaS VM Small (2 vCPU, 4 GB)',  hourlyRate: 4,  capacityRps: 100 },
    medium: { name: 'IaaS VM Medium (4 vCPU, 8 GB)', hourlyRate: 8,  capacityRps: 200 },
    large:  { name: 'IaaS VM Large (8 vCPU, 16 GB)', hourlyRate: 16, capacityRps: 400 }
  },
  RESERVED_DISCOUNT: 0.40,    // 40% off, charged for all 720 hours
  PAAS: {
    name: 'PaaS App Instance',
    hourlyRate: 6,
    capacityRps: 150
  },
  SAAS_PER_USER_MONTH: 150,   // Unlimited capacity
  ON_PREM: {
    hardwareOneTime: 240000,  // Over 36 months
    amortizeMonths: 36,
    monthlyPowerUpkeep: 3000,
    capacityRps: 400          // Same as VM Large
  },
  STORAGE_PER_GB_MONTH: 2,    // ₹2 per GB-month
  TRANSFER_OUT_PER_GB: 5,     // ₹5 per GB

  // Preset 24-hour traffic templates (req/s for hour 0 to 23)
  TEMPLATES: {
    college_erp: {
      label: 'College ERP (Daytime Peaks)',
      users: 250, storageGb: 120, dataOutGb: 200, osControl: false, dataOnCampus: true, sharedOrg: false, vmSize: 'medium',
      traffic: [10,10,10,10,15,25,50,110,240,360,390,370,290,320,350,300,210,130,80,55,40,30,20,15]
    },
    food_delivery: {
      label: 'Food Delivery (Lunch & Dinner Spikes)',
      users: 1500, storageGb: 250, dataOutGb: 600, osControl: false, dataOnCampus: false, sharedOrg: false, vmSize: 'medium',
      traffic: [40,25,15,10,10,15,30,60,90,110,150,340,480,410,190,120,140,220,390,540,510,360,200,90]
    },
    startup_saas: {
      label: 'ABES Startup MVP (Low Steady Load)',
      users: 80, storageGb: 40, dataOutGb: 60, osControl: false, dataOnCampus: false, sharedOrg: false, vmSize: 'small',
      traffic: [15,12,10,10,12,15,25,40,65,85,95,90,80,85,90,85,75,60,45,35,30,25,20,18]
    },
    custom_ai_lab: {
      label: 'Custom Linux / ML Backend (OS Control)',
      users: 120, storageGb: 500, dataOutGb: 400, osControl: true, dataOnCampus: false, sharedOrg: false, vmSize: 'large',
      traffic: [60,60,55,55,60,70,90,150,260,340,380,420,390,410,450,430,360,280,220,180,150,120,90,70]
    }
  }
};
