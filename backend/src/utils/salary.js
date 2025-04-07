/**
 * Effective monthly salary for a staff member.
 *
 * earned = salary when daysWorked >= 30, otherwise salary * daysWorked / 30
 * net    = max(0, earned - deduction)
 */
export function effectiveMonthlySalary(staff = {}) {
  const salary = Math.max(0, Math.round(Number(staff.salary) || 0));
  const days = Math.min(30, Math.max(0, Number(staff.daysWorked ?? staff.days ?? 30) || 0));
  const deduction = Math.max(0, Math.round(Number(staff.deduction) || 0));
  const earned = days >= 30 ? salary : Math.round((salary * days) / 30);
  return Math.max(0, earned - deduction);
}

export function salaryNet(salary, advance, debit) {
  return Math.max(
    0,
    Math.round(Number(salary) || 0) -
      Math.round(Number(advance) || 0) -
      Math.round(Number(debit) || 0)
  );
}

export function salaryRemaining(salary, advance, debit, paid) {
  return Math.max(0, salaryNet(salary, advance, debit) - Math.max(0, Math.round(Number(paid) || 0)));
}
