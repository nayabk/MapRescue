# Deploying BeaconSAR on AWS Lightsail or GCP Compute Engine

## 1. Push Project to Git
```bash
git init
git add .
git commit -m "Initial BeaconSAR deployment"
# Push to GitHub / GitLab (data/ and .env are excluded by .gitignore)
```

## 2. Launch an Ubuntu 24.04 VM
- **AWS Lightsail** (easiest, $5–$7/mo):
  1. Create Instance → Linux/Unix → OS Only → **Ubuntu 24.04 LTS** (1 GB RAM recommended).
  2. Networking tab → Attach a **Static IP** and allow **HTTP (80)** and **HTTPS (443)**.
- **GCP Compute Engine** (Free Tier eligible):
  1. Create Instance → `e2-micro` (`us-west1`, `us-central1`, or `us-east1`) or `e2-small`, **Ubuntu 24.04 LTS**, 30 GB disk.
  2. Check **Allow HTTP traffic** & **Allow HTTPS traffic**, and reserve a **Static External IP**.

## 3. Point Your Domain
Create a DNS `A` record pointing your domain (e.g. `rescue.yourdomain.com`) to the VM's static IP.

## 4. Run the One-Command Setup Script
Open Browser SSH on your VM and run:
```bash
git clone <your-repo-url> ~/beaconsar
cd ~/beaconsar
sudo bash deploy/setup-ubuntu.sh rescue.yourdomain.com
```

## 5. Enable Live Google Sign-In
1. In **Google Cloud Console → APIs & Services → Credentials → Create OAuth 2.0 Client ID (Web application)**:
   - Authorized JavaScript origin: `https://rescue.yourdomain.com`
   - Authorized redirect URI: `https://rescue.yourdomain.com/api/auth/google/callback`
2. Add your credentials to `~/beaconsar/.env`:
   ```bash
   nano ~/beaconsar/.env
   ```
3. Restart the app:
   ```bash
   pm2 restart beaconsar --update-env
   ```

## Redeploying Future Updates
```bash
cd ~/beaconsar && bash deploy/update.sh
```
