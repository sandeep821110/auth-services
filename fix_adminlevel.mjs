import mongoose from 'mongoose';

const uri = 'mongodb+srv://sandeepku821110:gIb5wY15Ic87StJZ@cluster0.fjczx0m.mongodb.net/auth_serviceses?retryWrites=true&w=majority&appName=Cluster0';
await mongoose.connect(uri);

const db = mongoose.connection.db;
const admins = db.collection('users');

// Find by email since we know it from the logs
const admin = await admins.findOne({ email: 's9570523147@gmail.com' });
if (admin) {
  console.log('Found user:', admin._id.toString());
  console.log('Current adminLevel:', admin.adminLevel);
  console.log('Current status:', admin.status);
  console.log('Current role:', admin.role);

  const validLevels = ['superadmin', 'manager', 'support'];
  if (!validLevels.includes(admin.adminLevel)) {
    await admins.updateOne(
      { _id: admin._id },
      { $set: { adminLevel: 'superadmin' } }
    );
    console.log('Fixed adminLevel to: superadmin');
  } else {
    console.log('adminLevel is already valid');
  }
} else {
  console.log('User not found by email');
}

// Also check all users for invalid adminLevel values
const allAdminUsers = await admins.find({ role: 'admin' }).toArray();
for (const u of allAdminUsers) {
  if (!validLevels.includes(u.adminLevel)) {
    console.log(`Fixing adminLevel for ${u.email}: "${u.adminLevel}" -> "superadmin"`);
    await admins.updateOne(
      { _id: u._id },
      { $set: { adminLevel: 'superadmin' } }
    );
  }
}
console.log('Done fixing all adminLevel values');

await mongoose.disconnect();
