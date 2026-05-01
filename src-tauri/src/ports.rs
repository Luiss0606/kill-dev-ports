use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::process::Command;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct PortInfo {
    pub port: u16,
    pub pid: u32,
    pub name: String,
}

const DEV_PORTS: &[u16] = &[
    1420, 3000, 3001, 3002, 3003, 3306, 4000, 4200, 4321, 5000, 5173, 5432,
    6379, 8000, 8080, 8081, 8888, 9000, 9090, 9229, 27017,
];

pub fn get_active_dev_ports() -> Vec<PortInfo> {
    let output = Command::new("lsof")
        .args(["-i", "-P", "-n", "-sTCP:LISTEN"])
        .output();

    match output {
        Ok(out) => {
            let stdout = String::from_utf8_lossy(&out.stdout);
            parse_lsof_output(&stdout)
        }
        Err(_) => vec![],
    }
}

fn parse_lsof_output(output: &str) -> Vec<PortInfo> {
    let mut ports = Vec::new();
    let mut seen: HashSet<u16> = HashSet::new();

    for line in output.lines().skip(1) {
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() < 9 {
            continue;
        }

        let name = parts[0].to_string();
        let pid: u32 = match parts[1].parse() {
            Ok(p) => p,
            Err(_) => continue,
        };

        // NAME column: "*:3000", "127.0.0.1:3000", "[::1]:3000"
        let addr = parts[8];
        let port: u16 = match addr.rfind(':') {
            Some(idx) => match addr[idx + 1..].parse() {
                Ok(p) => p,
                Err(_) => continue,
            },
            None => continue,
        };

        if DEV_PORTS.contains(&port) && !seen.contains(&port) {
            seen.insert(port);
            ports.push(PortInfo { port, pid, name });
        }
    }

    ports.sort_by_key(|p| p.port);
    ports
}

pub fn kill_process(pid: u32) -> Result<(), String> {
    let status = Command::new("kill")
        .args(["-9", &pid.to_string()])
        .status()
        .map_err(|e| e.to_string())?;

    if status.success() {
        Ok(())
    } else {
        Err(format!("Failed to kill PID {pid}"))
    }
}
