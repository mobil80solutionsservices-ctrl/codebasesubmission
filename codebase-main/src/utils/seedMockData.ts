import { supabase } from '../lib/supabase';

export async function seedMockProjects(userId: string, organizationId?: string) {
  const mockProjects = [
    {
      name: 'Posturely',
      alias: '@posturely',
      files: [
        {
          file_path: 'lib/screens/login_screen.dart',
          language: 'dart',
          code_content: `import 'package:flutter/material.dart';
import 'package:rive/rive.dart';

class LoginScreen extends StatefulWidget {
  @override
  _LoginScreenState createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();

  void _handleLogin() async {
    final email = _emailController.text;
    final password = _passwordController.text;
    // Authentication logic here
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Container(
        decoration: BoxDecoration(
          gradient: LinearGradient(
            colors: [Color(0xFF6B46C1), Color(0xFF4299E1)],
          ),
        ),
        child: SafeArea(
          child: Column(
            children: [
              RiveAnimation.asset('assets/giraffe.riv'),
              TextField(
                controller: _emailController,
                decoration: InputDecoration(labelText: 'Email'),
              ),
              TextField(
                controller: _passwordController,
                obscureText: true,
                decoration: InputDecoration(labelText: 'Password'),
              ),
              ElevatedButton(
                onPressed: _handleLogin,
                child: Text('Sign In'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}`,
          summary: 'Login screen UI with giraffe animation, gradient background, email/password fields, and sign-in button.',
          component_type: 'UI',
          tags: ['login', 'ui', 'flutter', 'animation', 'auth'],
        },
        {
          file_path: 'lib/services/api_service.dart',
          language: 'dart',
          code_content: `import 'package:dio/dio.dart';

class ApiService {
  final Dio _dio = Dio(BaseOptions(
    baseUrl: 'https://api.posturely.com',
    connectTimeout: Duration(seconds: 5),
    receiveTimeout: Duration(seconds: 3),
  ));

  Future<Map<String, dynamic>> login(String email, String password) async {
    try {
      final response = await _dio.post('/auth/login', data: {
        'email': email,
        'password': password,
      });
      return response.data;
    } catch (e) {
      throw Exception('Login failed: \$e');
    }
  }

  Future<List<dynamic>> getUserPosture() async {
    final response = await _dio.get('/posture/current');
    return response.data['readings'];
  }
}`,
          summary: 'API service handling HTTP requests for authentication and posture data retrieval using Dio.',
          component_type: 'API',
          tags: ['api', 'http', 'dio', 'auth', 'login', 'dart'],
        },
      ],
    },
    {
      name: 'Skilter',
      alias: '@skilter',
      files: [
        {
          file_path: 'src/components/LoginForm.tsx',
          language: 'typescript',
          code_content: `import React, { useState } from 'react';
import { useAuth } from '../hooks/useAuth';

export default function LoginForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { signIn, loading } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await signIn(email, password);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-500 to-purple-600">
      <form onSubmit={handleSubmit} className="max-w-md mx-auto p-8 bg-white rounded-2xl shadow-xl">
        <h2 className="text-3xl font-bold text-gray-900 mb-6">Welcome to Skilter</h2>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email"
          className="w-full px-4 py-3 border rounded-lg mb-4"
        />
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          className="w-full px-4 py-3 border rounded-lg mb-6"
        />
        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
        >
          {loading ? 'Signing in...' : 'Sign In'}
        </button>
      </form>
    </div>
  );
}`,
          summary: 'React login form component with email/password inputs, gradient background, and authentication integration.',
          component_type: 'UI',
          tags: ['login', 'ui', 'react', 'typescript', 'form', 'auth'],
        },
        {
          file_path: 'src/services/api.ts',
          language: 'typescript',
          code_content: `import axios from 'axios';

const api = axios.create({
  baseURL: process.env.REACT_APP_API_URL,
  timeout: 5000,
});

export const authAPI = {
  login: async (email: string, password: string) => {
    const response = await api.post('/auth/login', { email, password });
    return response.data;
  },

  signup: async (email: string, password: string, name: string) => {
    const response = await api.post('/auth/signup', { email, password, name });
    return response.data;
  },
};

export const skillsAPI = {
  getSkills: async () => {
    const response = await api.get('/skills');
    return response.data;
  },

  addSkill: async (skill: string) => {
    const response = await api.post('/skills', { skill });
    return response.data;
  },
};`,
          summary: 'API service layer with Axios for authentication and skills management endpoints.',
          component_type: 'API',
          tags: ['api', 'axios', 'http', 'auth', 'typescript'],
        },
      ],
    },
    {
      name: 'Sony Procurement',
      alias: '@sony',
      files: [
        {
          file_path: 'src/bluetooth/BLEHelper.swift',
          language: 'swift',
          code_content: `import CoreBluetooth

class BLEHelper: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    private var centralManager: CBCentralManager!
    private var discoveredPeripherals: [CBPeripheral] = []

    override init() {
        super.init()
        centralManager = CBCentralManager(delegate: self, queue: nil)
    }

    func startScanning() {
        if centralManager.state == .poweredOn {
            centralManager.scanForPeripherals(withServices: nil, options: nil)
        }
    }

    func connect(to peripheral: CBPeripheral) {
        peripheral.delegate = self
        centralManager.connect(peripheral, options: nil)
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        switch central.state {
        case .poweredOn:
            startScanning()
        default:
            print("Bluetooth not available")
        }
    }

    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String : Any], rssi RSSI: NSNumber) {
        if !discoveredPeripherals.contains(peripheral) {
            discoveredPeripherals.append(peripheral)
        }
    }
}`,
          summary: 'Bluetooth Low Energy helper for scanning, discovering, and connecting to BLE devices with reconnection logic.',
          component_type: 'Logic',
          tags: ['bluetooth', 'ble', 'swift', 'ios', 'connectivity'],
        },
        {
          file_path: 'src/api/procurement.ts',
          language: 'typescript',
          code_content: `import { api } from './client';

export interface ProcurementItem {
  id: string;
  name: string;
  quantity: number;
  vendor: string;
  status: 'pending' | 'approved' | 'ordered' | 'delivered';
}

export const procurementAPI = {
  getItems: async (): Promise<ProcurementItem[]> => {
    const response = await api.get('/procurement/items');
    return response.data;
  },

  createOrder: async (item: Omit<ProcurementItem, 'id'>) => {
    const response = await api.post('/procurement/orders', item);
    return response.data;
  },

  approveOrder: async (orderId: string) => {
    const response = await api.put(\`/procurement/orders/\${orderId}/approve\`);
    return response.data;
  },
};`,
          summary: 'Procurement API module for managing items, orders, and approval workflows.',
          component_type: 'API',
          tags: ['api', 'typescript', 'procurement', 'http'],
        },
      ],
    },
    {
      name: 'UrSeat',
      alias: '@urseat',
      files: [
        {
          file_path: 'lib/modules/floorplan/ble_locator.dart',
          language: 'dart',
          code_content: `import 'package:flutter_blue/flutter_blue.dart';
import 'dart:math';

class BLELocator {
  final FlutterBlue flutterBlue = FlutterBlue.instance;
  final List<BeaconData> beacons = [];

  Future<Position> locateDesk(String deskId) async {
    final results = await flutterBlue.scan(timeout: Duration(seconds: 4));

    List<BeaconSignal> signals = [];
    await for (final result in results) {
      if (result.device.name.startsWith('DESK_')) {
        final rssi = result.rssi;
        final distance = calculateDistance(rssi);
        signals.add(BeaconSignal(
          id: result.device.id.toString(),
          distance: distance,
          position: getBeaconPosition(result.device.name),
        ));
      }
    }

    return triangulate(signals);
  }

  double calculateDistance(int rssi) {
    final txPower = -59;
    return pow(10, (txPower - rssi) / (10 * 2)).toDouble();
  }

  Position triangulate(List<BeaconSignal> signals) {
    // Trilateration algorithm using beacon signals
    double x = 0, y = 0;
    double totalWeight = 0;

    for (final signal in signals) {
      final weight = 1 / signal.distance;
      x += signal.position.x * weight;
      y += signal.position.y * weight;
      totalWeight += weight;
    }

    return Position(x: x / totalWeight, y: y / totalWeight);
  }
}`,
          summary: 'BLE beacon-based indoor positioning system using triangulation to locate desks in office floorplans.',
          component_type: 'Logic',
          tags: ['bluetooth', 'ble', 'location', 'triangulation', 'dart', 'flutter'],
        },
      ],
    },
  ];

  for (const mockProject of mockProjects) {
    const { data: project, error: projectError } = await supabase
      .from('projects')
      .insert({
        name: mockProject.name,
        alias: mockProject.alias,
        owner_id: userId,
        organization_id: organizationId || null,
        file_count: mockProject.files.length,
      })
      .select()
      .single();

    if (projectError || !project) {
      console.error('Failed to create project:', projectError);
      continue;
    }

    for (const file of mockProject.files) {
      await supabase.from('code_files').insert({
        project_id: project.id,
        file_path: file.file_path,
        language: file.language,
        code_content: file.code_content,
        summary: file.summary,
        component_type: file.component_type,
        tags: file.tags,
      });
    }
  }

  return true;
}
