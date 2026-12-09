// Updated GST calculation module
/**
 * AquaWatch - Service Billing (bill.js)
 * Community Water Leakage and Quality Reporting System - SKCET
 * Used in Ex. 10 (variables and constants) and Ex. 11 to 13 (Git and GitHub).
 */

// 1. Constants
const TAX_RATE = 0.18; // 18% GST

// Formats a number with 2 decimals and Indian digit grouping
function formatMoney(value) {
  return value.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

// 2. Main calculation
function calculateBill() {
  let subtotal = 0; // changes while the rows are added up

  const rows = document.querySelectorAll("#billTable tbody tr");

  rows.forEach(function (row) {
    // Read the charge and remove any non-numeric characters
    const price = parseFloat(row.children[2].textContent.replace(/[^0-9.]/g, "")) || 0;

    // Read the quantity and fix empty or negative values
    const input = row.querySelector(".qty");
    let quantity = parseFloat(input.value);
    if (isNaN(quantity) || quantity < 0) {
      quantity = 0;
      input.value = 0;
    }

    // Item total
    const itemTotal = price * quantity;
    subtotal += itemTotal;
    row.querySelector(".item-total").textContent = formatMoney(itemTotal);
  });

  // 3. Tax and final total
  const tax = subtotal * TAX_RATE;
  const total = subtotal + tax;

  // 4. Update the summary
  document.getElementById("bRate").textContent = Math.round(TAX_RATE * 100);
  document.getElementById("bSub").textContent = formatMoney(subtotal);
  document.getElementById("bTax").textContent = formatMoney(tax);
  document.getElementById("bTotal").textContent = formatMoney(total);
}

// 5. Event listeners
document.addEventListener("DOMContentLoaded", function () {
  document.getElementById("bCalc").addEventListener("click", calculateBill);
  document.querySelectorAll(".qty").forEach(function (input) {
    input.addEventListener("input", calculateBill);
  });
  calculateBill(); // first calculation on page load
});
