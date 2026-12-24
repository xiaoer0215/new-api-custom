## v1.0.38 release notes

### Referral withdrawals

- Administrators can enter the amount paid when reviewing a withdrawal. The form shows how much will return to the user's available referral earnings before submission.
- If a user requests 500 and receives 400, the remaining 100 returns to their referral earnings. The withdrawal appears as **Partial success** with all three amounts.
- Withdrawal totals now reflect the amount paid. Existing full payments retain their original amounts.

### Referral commissions

- Administrators can set a repeat recharge rate for each inviter. The first recharge still earns 10%. A setting of 0 uses the default repeat rate of 5%.
- The referral dashboard, rules and administrator rankings show the rates used for settlement.

### Account and startup

- Protected API keys are copied after successful password verification.
- Returning visitors can load the site using cached public settings while the latest settings refresh.

### Upgrade

Back up the database before upgrading. The server adds columns automatically on startup. Update the server before serving the new dashboard.
