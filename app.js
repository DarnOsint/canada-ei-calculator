/**
 * Canadian Employment Insurance (EI) Calculator 2025
 * Pure vanilla JavaScript — no dependencies.
 */

(function () {
    'use strict';

    // ── 2025 EI Constants ──────────────────────────────────────────────
    const EI = {
        MAX_INSURABLE_EARNINGS: 65700,
        PREMIUM_RATE: 0.0164,           // 1.64%
        MAX_ANNUAL_PREMIUM: 1077.48,    // 65700 * 0.0164
        MAX_WEEKLY_BENEFIT: 695,
        BENEFIT_RATE: 0.55,             // 55%
        MAX_WEEKLY_INSURABLE: 1263.46,  // 65700 / 52
        WAITING_PERIOD_WEEKS: 1,
    };

    // Benefit durations by claim type
    const CLAIM_TYPES = {
        'regular': {
            label: 'Regular Benefits',
            minWeeks: 14,
            maxWeeks: 45,
            minHours: null, // varies by unemployment rate
            benefitRate: EI.BENEFIT_RATE,
        },
        'maternity': {
            label: 'Maternity Benefits',
            minWeeks: 15,
            maxWeeks: 15,
            minHours: 600,
            benefitRate: EI.BENEFIT_RATE,
        },
        'parental-standard': {
            label: 'Parental Benefits (Standard)',
            minWeeks: 40,
            maxWeeks: 40,
            minHours: 600,
            benefitRate: EI.BENEFIT_RATE,
        },
        'parental-extended': {
            label: 'Parental Benefits (Extended)',
            minWeeks: 69,
            maxWeeks: 69,
            minHours: 600,
            benefitRate: 0.33, // 33% for extended
        },
        'sickness': {
            label: 'Sickness Benefits',
            minWeeks: 26,
            maxWeeks: 26,
            minHours: 600,
            benefitRate: EI.BENEFIT_RATE,
        },
    };

    // Variable best weeks table: regional unemployment rate → number of best weeks
    // Lower unemployment → more best weeks required (harder criteria)
    const BEST_WEEKS_TABLE = [
        { maxRate: 4.0, bestWeeks: 22 },
        { maxRate: 5.0, bestWeeks: 21 },
        { maxRate: 6.0, bestWeeks: 20 },
        { maxRate: 7.0, bestWeeks: 19 },
        { maxRate: 8.0, bestWeeks: 18 },
        { maxRate: 9.0, bestWeeks: 17 },
        { maxRate: 10.0, bestWeeks: 16 },
        { maxRate: 11.0, bestWeeks: 15 },
        { maxRate: 13.0, bestWeeks: 14 },
        { maxRate: Infinity, bestWeeks: 14 },
    ];

    // Minimum insurable hours for regular benefits by unemployment rate
    const MIN_HOURS_TABLE = [
        { maxRate: 6.0, minHours: 700 },
        { maxRate: 7.0, minHours: 665 },
        { maxRate: 8.0, minHours: 630 },
        { maxRate: 9.0, minHours: 595 },
        { maxRate: 10.0, minHours: 560 },
        { maxRate: 11.0, minHours: 525 },
        { maxRate: 12.0, minHours: 490 },
        { maxRate: 13.0, minHours: 455 },
        { maxRate: Infinity, minHours: 420 },
    ];

    // Regular benefits: weeks payable depends on hours worked and unemployment rate
    // This is a simplified lookup; real Service Canada tables are more granular.
    function getRegularWeeksPayable(hours, unemploymentRate) {
        // Minimum 14 weeks, maximum 45 weeks
        // More hours + higher unemployment = more weeks
        const minHours = getMinHoursForRegular(unemploymentRate);
        if (hours < minHours) return 0;

        // Approximate: each additional 35 hours above minimum ≈ 1 extra week
        const extraHours = hours - minHours;
        const extraWeeks = Math.floor(extraHours / 35);
        const weeks = 14 + extraWeeks;

        // Higher unemployment rate gives a small bonus
        let bonus = 0;
        if (unemploymentRate > 10) bonus = Math.floor((unemploymentRate - 10) * 2);

        return Math.min(Math.max(weeks + bonus, 14), 45);
    }

    function getMinHoursForRegular(rate) {
        for (const entry of MIN_HOURS_TABLE) {
            if (rate <= entry.maxRate) return entry.minHours;
        }
        return 420;
    }

    function getBestWeeksCount(rate) {
        for (const entry of BEST_WEEKS_TABLE) {
            if (rate <= entry.maxRate) return entry.bestWeeks;
        }
        return 14;
    }

    // ── DOM References ─────────────────────────────────────────────────
    const form = document.getElementById('ei-form');
    const claimTypeSelect = document.getElementById('claim-type');
    const weeklyEarningsInput = document.getElementById('weekly-earnings');
    const regionSelect = document.getElementById('region');
    const customRateGroup = document.getElementById('custom-rate-group');
    const unemploymentRateInput = document.getElementById('unemployment-rate');
    const hoursWorkedInput = document.getElementById('hours-worked');
    const numBestWeeksInput = document.getElementById('num-best-weeks');
    const bestWeeksHint = document.getElementById('best-weeks-hint');
    const bestWeeksContainer = document.getElementById('best-weeks-container');
    const bestWeeksInputsDiv = document.getElementById('best-weeks-inputs');
    const resultsCard = document.getElementById('results');
    const eligibilityWarning = document.getElementById('eligibility-warning');
    const warningText = document.getElementById('warning-text');

    // Result fields
    const resultFields = {
        claimType: document.getElementById('result-claim-type'),
        weeklyBenefit: document.getElementById('result-weekly-benefit'),
        benefitRate: document.getElementById('result-benefit-rate'),
        avgEarnings: document.getElementById('result-avg-earnings'),
        bestWeeks: document.getElementById('result-best-weeks'),
        maxWeeks: document.getElementById('result-max-weeks'),
        totalBenefits: document.getElementById('result-total-benefits'),
        waitingPeriod: document.getElementById('result-waiting-period'),
        maxInsurable: document.getElementById('result-max-insurable'),
        annualPremium: document.getElementById('result-annual-premium'),
    };

    // ── Helpers ────────────────────────────────────────────────────────
    function formatCurrency(val) {
        return '$' + val.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function getUnemploymentRate() {
        if (regionSelect.value === 'custom') {
            return parseFloat(unemploymentRateInput.value) || 0;
        }
        return parseFloat(regionSelect.value) || 0;
    }

    function updateBestWeeksDisplay() {
        const rate = getUnemploymentRate();
        const bestWeeks = getBestWeeksCount(rate);
        numBestWeeksInput.value = bestWeeks;
        bestWeeksHint.textContent = rate > 0
            ? `${bestWeeks} best weeks required for ${rate}% unemployment rate`
            : 'Will be determined by unemployment rate';

        // Build individual week inputs
        buildBestWeeksInputs(bestWeeks);
    }

    function buildBestWeeksInputs(count) {
        if (count <= 0) {
            bestWeeksContainer.style.display = 'none';
            return;
        }
        bestWeeksContainer.style.display = 'block';
        bestWeeksInputsDiv.innerHTML = '';

        // Pre-fill from the single weekly earnings field if it has a value
        const defaultVal = weeklyEarningsInput.value || '';

        for (let i = 1; i <= count; i++) {
            const row = document.createElement('div');
            row.className = 'best-week-row';

            const label = document.createElement('span');
            label.textContent = `Week ${i}`;

            const wrapper = document.createElement('div');
            wrapper.className = 'input-prefix';
            wrapper.style.flex = '1';

            const prefix = document.createElement('span');
            prefix.className = 'prefix';
            prefix.textContent = '$';

            const input = document.createElement('input');
            input.type = 'number';
            input.min = '0';
            input.step = '0.01';
            input.placeholder = 'Gross earnings';
            input.className = 'best-week-input';
            input.value = defaultVal;

            wrapper.appendChild(prefix);
            wrapper.appendChild(input);
            row.appendChild(label);
            row.appendChild(wrapper);
            bestWeeksInputsDiv.appendChild(row);
        }
    }

    // ── Event Listeners ────────────────────────────────────────────────
    regionSelect.addEventListener('change', function () {
        customRateGroup.style.display = this.value === 'custom' ? 'block' : 'none';
        if (this.value !== 'custom') {
            unemploymentRateInput.value = this.value;
        }
        updateBestWeeksDisplay();
    });

    unemploymentRateInput.addEventListener('input', updateBestWeeksDisplay);

    weeklyEarningsInput.addEventListener('change', function () {
        // Auto-fill best week inputs when the main field changes
        const inputs = bestWeeksInputsDiv.querySelectorAll('.best-week-input');
        inputs.forEach(function (inp) {
            if (!inp.value) inp.value = weeklyEarningsInput.value;
        });
    });

    form.addEventListener('reset', function () {
        setTimeout(function () {
            customRateGroup.style.display = 'block';
            regionSelect.value = 'custom';
            unemploymentRateInput.value = '';
            numBestWeeksInput.value = '';
            bestWeeksContainer.style.display = 'none';
            bestWeeksInputsDiv.innerHTML = '';
            resultsCard.style.display = 'none';
            eligibilityWarning.style.display = 'none';
        }, 0);
    });

    form.addEventListener('submit', function (e) {
        e.preventDefault();
        calculateBenefits();
    });

    // ── Calculation ────────────────────────────────────────────────────
    function calculateBenefits() {
        const claimType = claimTypeSelect.value;
        const claim = CLAIM_TYPES[claimType];
        const unemploymentRate = getUnemploymentRate();
        const hoursWorked = parseInt(hoursWorkedInput.value) || 0;
        const bestWeeksCount = getBestWeeksCount(unemploymentRate);

        // Gather best weeks earnings
        const weekInputs = bestWeeksInputsDiv.querySelectorAll('.best-week-input');
        let totalBestWeeksEarnings = 0;
        let weeksWithData = 0;

        if (weekInputs.length > 0) {
            weekInputs.forEach(function (inp) {
                const val = parseFloat(inp.value) || 0;
                if (val > 0) {
                    totalBestWeeksEarnings += val;
                    weeksWithData++;
                }
            });
        }

        // Fall back to the single earnings field if no individual weeks entered
        if (weeksWithData === 0) {
            const singleEarnings = parseFloat(weeklyEarningsInput.value) || 0;
            totalBestWeeksEarnings = singleEarnings * bestWeeksCount;
            weeksWithData = bestWeeksCount;
        }

        // Average weekly insurable earnings
        const divisor = Math.max(weeksWithData, bestWeeksCount);
        let avgWeeklyEarnings = totalBestWeeksEarnings / divisor;

        // Cap at maximum weekly insurable earnings
        avgWeeklyEarnings = Math.min(avgWeeklyEarnings, EI.MAX_WEEKLY_INSURABLE);

        // Benefit rate
        const benefitRate = claim.benefitRate;

        // Weekly benefit amount
        let weeklyBenefit = avgWeeklyEarnings * benefitRate;
        weeklyBenefit = Math.min(weeklyBenefit, EI.MAX_WEEKLY_BENEFIT);
        weeklyBenefit = Math.max(weeklyBenefit, 0);

        // Check eligibility (hours)
        let eligible = true;
        let warningMessage = '';
        let requiredHours;

        if (claimType === 'regular') {
            requiredHours = getMinHoursForRegular(unemploymentRate);
        } else {
            requiredHours = claim.minHours;
        }

        if (hoursWorked < requiredHours) {
            eligible = false;
            warningMessage = `You may not be eligible. Your claim type requires at least ${requiredHours} insurable hours, but you entered ${hoursWorked} hours. You need ${requiredHours - hoursWorked} more hours to qualify.`;
        }

        // Maximum weeks payable
        let maxWeeks;
        if (claimType === 'regular') {
            maxWeeks = getRegularWeeksPayable(hoursWorked, unemploymentRate);
        } else {
            maxWeeks = claim.maxWeeks;
        }

        // Total benefits (excluding waiting period week)
        const payableWeeks = Math.max(maxWeeks, 0);
        const totalBenefits = weeklyBenefit * payableWeeks;

        // Annual premium
        const annualEarnings = avgWeeklyEarnings * 52;
        const insuredEarnings = Math.min(annualEarnings, EI.MAX_INSURABLE_EARNINGS);
        const annualPremium = Math.min(insuredEarnings * EI.PREMIUM_RATE, EI.MAX_ANNUAL_PREMIUM);

        // ── Display Results ────────────────────────────────────────────
        resultFields.claimType.textContent = claim.label;
        resultFields.weeklyBenefit.textContent = formatCurrency(weeklyBenefit);
        resultFields.benefitRate.textContent = (benefitRate * 100).toFixed(0) + '% of avg. weekly earnings';
        resultFields.avgEarnings.textContent = formatCurrency(avgWeeklyEarnings);
        resultFields.bestWeeks.textContent = bestWeeksCount + ' weeks';
        resultFields.maxWeeks.textContent = maxWeeks + ' weeks';
        resultFields.totalBenefits.textContent = formatCurrency(totalBenefits);
        resultFields.waitingPeriod.textContent = EI.WAITING_PERIOD_WEEKS + ' week (unpaid)';
        resultFields.maxInsurable.textContent = formatCurrency(EI.MAX_INSURABLE_EARNINGS);
        resultFields.annualPremium.textContent = formatCurrency(annualPremium);

        // Warning
        if (!eligible) {
            warningText.textContent = warningMessage;
            eligibilityWarning.style.display = 'block';
        } else {
            eligibilityWarning.style.display = 'none';
        }

        // Show results
        resultsCard.style.display = 'block';
        resultsCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    // ── Initialize ─────────────────────────────────────────────────────
    customRateGroup.style.display = 'block';
    updateBestWeeksDisplay();
})();
