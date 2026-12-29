-- Private sync is gone (D90): no copy of anyone’s data stays here. The next migration drops the table, once no Worker uses it.
DELETE FROM sync;
