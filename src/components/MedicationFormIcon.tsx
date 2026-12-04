import React from 'react';
import {
  Bandage,
  Droplets,
  FlaskConical,
  Pill,
  Pipette,
  SprayCan,
  Syringe,
  Tablets,
} from 'lucide-react';
import { MedicationForm } from '../types/medication';

interface MedicationFormIconProps {
  form: MedicationForm;
  className?: string;
}

export const MedicationFormIcon: React.FC<MedicationFormIconProps> = ({
  form,
  className = 'w-5 h-5',
}) => {
  switch (form) {
    case 'tablet':
      return <Tablets className={className} />;
    case 'capsule':
      return <Pill className={className} />;
    case 'syrup':
      return <FlaskConical className={className} />;
    case 'drops':
      return <Droplets className={className} />;
    case 'powder':
      return <Pipette className={className} />;
    case 'spray':
      return <SprayCan className={className} />;
    case 'injection':
      return <Syringe className={className} />;
    case 'ointment':
      return <Bandage className={className} />;
    default:
      return <Pill className={className} />;
  }
};
