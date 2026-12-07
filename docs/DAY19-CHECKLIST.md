# Day 19: real run on the test environment

The local run on Mon 7 Dec passed 118 of 118 checks over the API (see
"Day 19" in `docs/PROGRESS.md`). This list is the same run done by hand
on the test environment, with real inboxes, real uploads and real chat.
That is what the local run could not check.

Website: https://muhrak.vercel.app · Admin: https://muhrak-admin.vercel.app/admin/login

## Before you start

- **Five real email inboxes** that you can open: Buyer A, Buyer B, Parts
  seller, Manufacturer, and your admin account. Use at least one Gmail and
  one Outlook/Hotmail, so you see how each provider treats our mail.
- **Name the accounts clearly**, e.g. "TEST Buyer A". Orders can never be
  deleted (by design), so the test orders stay in the history. When you
  finish, suspend the test accounts in Admin > Users.
- Have a phone ready for the admin two-factor code, and test at least
  one flow on the phone's browser.
- Muhrak AI costs about US$0.004 a photo. One or two photos is enough.

For every email, write down: **arrived? inbox or spam? links work?**

## 1. Sign-up and verification

| # | Do | Expect |
|---|----|--------|
| 1.1 | Sign up Buyer A and Buyer B (buyer side) | Code email in under a minute; the code signs you in |
| 1.2 | Sign up the parts seller: Seller side, "Parts seller" | Code email; the seller dashboard |
| 1.3 | Sign up the manufacturer: Seller side, "Manufacturer" | Code email; the sidebar says "Manufacturer account", no RFQ Inbox or Orders |
| 1.4 | Try the buyer's email and password on the seller login | Refused |
| 1.5 | Both sellers: fill the company profile, cover photo, documents; submit | "Waiting for review" |
| 1.6 | Admin: log in (password + phone code), approve both sellers | Each seller gets a "verified" email |
| 1.7 | Each seller: add a product with photos and publish it | It shows under Sellers or Manufacturers, and in part search |

## 2. Cash order completed (Buyer A ↔ Parts seller)

| # | Do | Expect |
|---|----|--------|
| 2.1 | Buyer A: open the seller's product, "Request quote" | Seller gets a "New quote request" email |
| 2.2 | Seller: RFQ Inbox, send a quotation (2 items + shipping) | Buyer gets a "New quotation" email; the total adds up |
| 2.3 | Buyer and seller chat in Messages, send a photo | Both see it; the bell shows new messages |
| 2.4 | Buyer: confirm the quotation, enter the delivery address | Seller gets a "New order … please confirm" email |
| 2.5 | Seller: Confirm → Packed → Shipped (courier, tracking) → Delivered | Buyer gets "confirmed", "on its way", "delivered: please confirm" |
| 2.6 | Buyer: "Confirm receipt" | "Complete"; the seller gets "Order … is complete" |

## 3. Order cancelled, declined and refused

| # | Do | Expect |
|---|----|--------|
| 3.1 | Buyer A: new request → quote → order, then Cancel before it ships | Seller gets "cancelled" email; the quotation can be confirmed again |
| 3.2 | Buyer B: new order; Seller: Decline it with a reason | Buyer B gets "declined" with the reason |
| 3.3 | Buyer B: new order; Seller: Confirm → Shipped → "Refused at the door" | Buyer B gets "marked as refused"; Buyer B cannot cancel once shipped |

## 4. Problem report, admin resolves

| # | Do | Expect |
|---|----|--------|
| 4.1 | Buyer A: new order taken to Delivered, then "Report a problem" | Seller AND every admin get the problem email |
| 4.2 | Buyer A: the order page | "Confirm receipt" is gone while Muhrak looks into it |
| 4.3 | Admin: Orders → the order → resolve "Complete" (admin password) | Both sides get "Muhrak resolved the problem"; it is in the audit log |

## 5. Manufacturer

| # | Do | Expect |
|---|----|--------|
| 5.1 | Buyer B: Manufacturers → the manufacturer's product → "Send inquiry" | Manufacturer gets a "New inquiry" email (link opens Messages) |
| 5.2 | Manufacturer: reply in Messages | Buyer sees the reply; there is no quotation or order button |

## 6. Account and the rest

| # | Do | Expect |
|---|----|--------|
| 6.1 | Buyer A: Forgot password, use the link, log in with the new password | Reset email; the old password stops working; the seller side stays signed in |
| 6.2 | Muhrak AI: one photo of a real part | A result; tapping a seller opens the quote form |
| 6.3 | Garage: Buyer posts a part; Parts seller replies | Buyer gets a reply email and the chat in Messages; the manufacturer has no reply button |
| 6.4 | Error alert: nothing to do; if an alert email comes, send it to me | Admin gets "ops-alert" emails only when something failed |

## When you finish

- Suspend the five test accounts (Admin > Users), or keep them for testers.
- Send me every row that did not match, and every email that went to spam.
- Load the first real sellers' products (sellers sign up and add their own,
  or send me a list to load).
