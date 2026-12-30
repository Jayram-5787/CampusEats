-- setup.py creates both login accounts from local credentials.
-- No database owner, application or analyst password is stored in this file.
USE campuseats;

-- The application can update kitchen orders and run order procedures.
-- DELETE is only needed for a favourite toggle and the lab's temporary category.
GRANT SELECT, INSERT, UPDATE, EXECUTE, SHOW VIEW ON campuseats.* TO 'campuseats_app'@'%';
GRANT DELETE ON campuseats.Favourite TO 'campuseats_app'@'%';
GRANT DELETE ON campuseats.Category TO 'campuseats_app'@'%';

-- A demonstration role without a password or direct login.
CREATE ROLE IF NOT EXISTS 'campuseats_stall_owner';
GRANT SELECT ON campuseats.Orders TO 'campuseats_stall_owner';
GRANT SELECT ON campuseats.OrderItem TO 'campuseats_stall_owner';
GRANT SELECT ON campuseats.MenuItem TO 'campuseats_stall_owner';
GRANT SELECT ON campuseats.v_order_details TO 'campuseats_stall_owner';
GRANT UPDATE (status) ON campuseats.Orders TO 'campuseats_stall_owner';
GRANT UPDATE (is_available) ON campuseats.MenuItem TO 'campuseats_stall_owner';

-- The SQL lab reads the demo tables, views and one read-only function.
-- It cannot call procedures that write data.
GRANT SELECT, SHOW VIEW ON campuseats.* TO 'campuseats_analyst'@'%';
GRANT EXECUTE ON FUNCTION campuseats.get_estimated_wait TO 'campuseats_analyst'@'%';
