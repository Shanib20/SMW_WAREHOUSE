# Selection Mobile World Warehouse

A mobile-first web app that helps Selection Mobile World staff find phone covers and keep stock counts current across the shop's storage boxes.

## Features

- Find a cover by phone model, including models that fit the same cover.
- View quantities by box and update stock as covers are added or sold.
- Review stock changes with the quantity, time, and staff member recorded.
- Give staff access through an owner-issued registration code.
- Import and export inventory as CSV from the owner dashboard.

## Tech stack

- **Frontend** uses React, TypeScript, Vite, and Tailwind CSS.
- **Backend** uses Supabase for PostgreSQL, authentication, real-time stock updates, and Edge Functions for staff registration and password resets.

## Deployment

The frontend is deployed on Cloudflare Pages. Pushes to the `main` branch on GitHub automatically build and deploy the site. Supabase hosts the database and authentication.

[Open the live website](https://smw-warehouse.pages.dev/)
