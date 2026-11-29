-- All these tables belonged exclusively to the retired health/TCP/ICMP charts.
DROP TABLE IF EXISTS samples;
DROP TABLE IF EXISTS events;
DROP TABLE IF EXISTS latest;
DROP TABLE IF EXISTS buckets;
DROP TABLE IF EXISTS link_packet_buckets;
DROP TABLE IF EXISTS link_ipv6_packet_buckets;
DELETE FROM aggregate_windows WHERE source='mac';
UPDATE aggregate_windows
 SET payload=json_remove(payload,'$.checks','$.events','$.observedEgress','$.last.checks')
 WHERE source='vps' AND (json_type(payload,'$.checks') IS NOT NULL OR json_type(payload,'$.events') IS NOT NULL OR json_type(payload,'$.observedEgress') IS NOT NULL OR json_type(payload,'$.last.checks') IS NOT NULL);
UPDATE reports SET egress='' WHERE egress<>'';
