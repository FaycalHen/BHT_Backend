Migration steps to add minutes_per_m3 and load_minutes to Delivery model

1) Backup your database (recommended).

# Example for PostgreSQL (PowerShell) - adjust connection settings
# This will create a dump file in the current directory named backup.sql
$env:PGHOST = "localhost"
$env:PGPORT = "5432"
$env:PGUSER = "your_db_user"
$env:PGPASSWORD = "your_db_password"
$env:PGDATABASE = "your_db_name"

# Run pg_dump
pg_dump -h $env:PGHOST -p $env:PGPORT -U $env:PGUSER -F c -b -v -f "backup_$(Get-Date -Format 'yyyyMMdd_HHmmss').dump" $env:PGDATABASE

2) Generate and apply Prisma migration

# From back-end folder in PowerShell
cd c:\Users\PC COM\Desktop\BHT\back-end
npx prisma migrate dev --name add_minutes_fields

# If you prefer to create SQL migration without applying immediately
npx prisma migrate dev --create-only --name add_minutes_fields

3) Restart backend server

# Example (if using npm script)
npm run dev

Notes:
- Ensure .env DATABASE_URL points to your Postgres instance.
- The migration will add two nullable integer columns to the Delivery table: minutes_per_m3, load_minutes.
- Existing rows will not be modified - you may want to run a small update to populate load_minutes for existing deliveries where volume_m3 is present.

Example SQL to populate load_minutes for existing rows (optional):
UPDATE "Delivery" SET load_minutes = CEIL(COALESCE(minutes_per_m3,5) * COALESCE(volume_m3,0));

If you want I can generate a SQL script to update existing rows after you run the migration.