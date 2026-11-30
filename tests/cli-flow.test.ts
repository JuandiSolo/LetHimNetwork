/**
 * Test CLI flow - enable, configure terminal, hostname, ip address, no shutdown
 */
import { describe, it, expect } from 'vitest';
import { executeCliOption, createTerminalSession } from '@core/cli';
import { createInitialRouterState } from '@core/cliMenu';
import { createPhysicalAssignment } from '@core/scenario';
import type { AddressPlan } from '@core/types';

describe('CLI Flow Tests', () => {
  const seed = 12345;
  const physicalAssignment = createPhysicalAssignment(seed);

  // Mock address plan for value selectors
  const mockAddressPlan: AddressPlan = {
    r1: { g0_0: '192.168.10.1', g0_1: '192.168.20.1' },
    r2: { g0_0: '192.168.10.2', g0_1: '192.168.30.1', loopback2: '172.16.1.1' },
    r3: { g0_0: '192.168.20.2', g0_1: '192.168.40.1', loopback3: '172.17.1.1' },
    pc1: { ip: '192.168.30.10', mask: '255.255.255.0', gateway: '192.168.30.1' },
    pc2: { ip: '192.168.40.10', mask: '255.255.255.0', gateway: '192.168.40.1' },
    yx: '10',
    input: { section: 1, group: 1 },
  };

  it('should not duplicate commands in a full flow', () => {
    let routerState = createInitialRouterState('R1', physicalAssignment, seed);
    routerState.running.hostname = 'Router-5';

    let session = createTerminalSession('R1', routerState);
    session.mode = 'user';

    // 1. enable
    let result = executeCliOption('R1', routerState, session, 'enable', physicalAssignment, mockAddressPlan);
    routerState = result.newRouterState;
    session = result.newSession;

    // 2. configure terminal
    result = executeCliOption('R1', routerState, session, 'config-t', physicalAssignment, mockAddressPlan);
    routerState = result.newRouterState;
    session = result.newSession;

    // 3. hostname R1 (value-select)
    result = executeCliOption('R1', routerState, session, 'hostname', physicalAssignment, mockAddressPlan);
    routerState = result.newRouterState;
    session = result.newSession;

    // 4. hostname-set R1
    result = executeCliOption('R1', routerState, session, 'hostname-set', physicalAssignment, mockAddressPlan, 'R1');
    routerState = result.newRouterState;
    session = result.newSession;

    // 5. interface GigabitEthernet0/0
    result = executeCliOption('R1', routerState, session, 'int-wan', physicalAssignment, mockAddressPlan);
    routerState = result.newRouterState;
    session = result.newSession;

    // 6. ip address 192.168.10.1 255.255.255.0 (value-select for ip)
    result = executeCliOption('R1', routerState, session, 'ip-address', physicalAssignment, mockAddressPlan);
    routerState = result.newRouterState;
    session = result.newSession;

    // 7. ip-address-set with IP and mask
    result = executeCliOption('R1', routerState, session, 'ip-address-set', physicalAssignment, mockAddressPlan, '192.168.10.1', '255.255.255.0');
    routerState = result.newRouterState;
    session = result.newSession;

    // 8. no shutdown
    result = executeCliOption('R1', routerState, session, 'no-shutdown', physicalAssignment, mockAddressPlan);
    routerState = result.newRouterState;
    session = result.newSession;

    // 9. exit to config
    result = executeCliOption('R1', routerState, session, 'exit', physicalAssignment, mockAddressPlan);
    routerState = result.newRouterState;
    session = result.newSession;

    // 10. interface GigabitEthernet0/1
    result = executeCliOption('R1', routerState, session, 'int-lan', physicalAssignment, mockAddressPlan);
    routerState = result.newRouterState;
    session = result.newSession;

    // 11. ip address 192.168.20.1 255.255.255.0
    result = executeCliOption('R1', routerState, session, 'ip-address', physicalAssignment, mockAddressPlan);
    routerState = result.newRouterState;
    session = result.newSession;

    result = executeCliOption('R1', routerState, session, 'ip-address-set', physicalAssignment, mockAddressPlan, '192.168.20.1', '255.255.255.0');
    routerState = result.newRouterState;
    session = result.newSession;

    // 12. no shutdown
    result = executeCliOption('R1', routerState, session, 'no-shutdown', physicalAssignment, mockAddressPlan);
    routerState = result.newRouterState;
    session = result.newSession;

    // 13. end
    result = executeCliOption('R1', routerState, session, 'end', physicalAssignment, mockAddressPlan);
    routerState = result.newRouterState;
    session = result.newSession;

    console.log('Final output:');
    session.output.forEach((line, i) => console.log(`${i}: ${line}`));

    // Check for duplicates - each command should appear once
    const outputStr = session.output.join('\n');

    // Count occurrences of each command
    const enableCount = (outputStr.match(/enable/g) || []).length;
    const configTCount = (outputStr.match(/configure terminal/g) || []).length;
    const hostnameCount = (outputStr.match(/hostname R1/g) || []).length;
    const ipAddressCount = (outputStr.match(/ip address 192.168.10.1 255.255.255.0/g) || []).length;
    const ipAddress2Count = (outputStr.match(/ip address 192.168.20.1 255.255.255.0/g) || []).length;
    const noShutdownCount = (outputStr.match(/no shutdown/g) || []).length;

    console.log('Counts:', { enableCount, configTCount, hostnameCount, ipAddressCount, ipAddress2Count, noShutdownCount });

    // Each command should appear exactly once (except no shutdown appears twice - once per interface)
    expect(enableCount).toBe(1);
    expect(configTCount).toBe(1);
    expect(hostnameCount).toBe(1);
    expect(ipAddressCount).toBe(1);
    expect(ipAddress2Count).toBe(1);
    expect(noShutdownCount).toBe(2); // Two interfaces

    // Check running config shows no shutdown
    const runningConfig = routerState.running;
    expect(runningConfig.interfaces['GigabitEthernet0/0'].shutdown).toBe(false);
    expect(runningConfig.interfaces['GigabitEthernet0/1'].shutdown).toBe(false);
    expect(runningConfig.interfaces['GigabitEthernet0/0'].ip).toBe('192.168.10.1');
    expect(runningConfig.interfaces['GigabitEthernet0/1'].ip).toBe('192.168.20.1');
    expect(runningConfig.hostname).toBe('R1');
  });
});