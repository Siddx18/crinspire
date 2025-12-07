import React, { useState, useEffect } from 'react';
import { BookOpen, Clock, PlayCircle, ShieldCheck, Lock, ArrowDownUp, LogOut, LayoutDashboard, Crown, Loader2 } from 'lucide-react';
import { ExamPaper, UserResponse, Section, Question, RazorpayPaymentHandlerResponse, QuestionType } from './types';
import StudentExamInterface from './components/StudentExamInterface';
import AdminPanel from './components/AdminPanel';
import InstructionScreen from './components/InstructionScreen';
import LoginScreen from './components/LoginScreen';
import ResultScreen from './components/ResultScreen';
import HomePage from './components/HomePage';
import PricingPage from './components/PricingPage';
import ProfileDashboard from './components/ProfileDashboard';
import CrinspireLogo from './components/CrinspireLogo';
import { supabase } from './supabaseClient';

// Replace this with your actual Razorpay Key ID
const RAZORPAY_KEY_ID = 'rzp_test_YourKeyIdHere'; 

type AppView = 'HOMEPAGE' | 'PRICING' | 'DASHBOARD' | 'ADMIN' | 'INSTRUCTIONS' | 'EXAM' | 'LOGIN' | 'RESULT';
type SortOrder = 'NEWEST' | 'OLDEST';
type SubscriptionTier = 'FREE' | 'PRO_MONTHLY' | 'PRO_SAVER';

interface StudentDetails {
    name: string;
    email: string;
    age?: string;
    subscriptionStart?: string;
    subscriptionEnd?: string;
}

const App: React.FC = () => {
  const [view, setView] = useState<AppView>('HOMEPAGE');
  const [exams, setExams] = useState<ExamPaper[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [loadingExams, setLoadingExams] = useState(true);
  
  // User Session State
  const [studentDetails, setStudentDetails] = useState<StudentDetails>({ name: 'Guest', email: 'guest@example.com' });
  const [subscription, setSubscription] = useState<SubscriptionTier>('FREE');
  const [isAuthenticatedInstructor, setIsAuthenticatedInstructor] = useState(false);
  const [isAuthenticatedStudent, setIsAuthenticatedStudent] = useState(false);

  // Filter & Sort State
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [sortOrder, setSortOrder] = useState<SortOrder>('NEWEST');
  
  // State for results
  const [sessionResponses, setSessionResponses] = useState<UserResponse>({});

  // --- Supabase Data Fetching ---

  useEffect(() => {
      checkUserSession();
      fetchExams();
  }, []);

  const checkUserSession = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
          const userEmail = session.user.email || '';

          // 1. Check if user is an Admin (Whitelist)
          const { data: whitelistData } = await supabase
              .from('admin_whitelist')
              .select('email')
              .eq('email', userEmail)
              .maybeSingle();

          const isAdmin = !!whitelistData;
          
          if (isAdmin) {
              setIsAuthenticatedInstructor(true);
              setSubscription('PRO_SAVER'); // Admins get automatic Premium
          }

          // 2. Fetch Profile for Premium Status (if not admin)
          const { data: profile } = await supabase
              .from('profiles')
              .select('is_premium, full_name, age, subscription_start_date, subscription_expiry_date')
              .eq('id', session.user.id)
              .maybeSingle();

          setStudentDetails({
              name: profile?.full_name || session.user.user_metadata.full_name || 'Student',
              email: userEmail,
              age: profile?.age || session.user.user_metadata.age || '',
              subscriptionStart: profile?.subscription_start_date,
              subscriptionEnd: profile?.subscription_expiry_date
          });
          
          // If not admin, check DB for premium status
          if (!isAdmin && profile?.is_premium) {
              setSubscription('PRO_SAVER'); 
          }
          
          setIsAuthenticatedStudent(true);
      }
  };

  const fetchExams = async () => {
    setLoadingExams(true);
    try {
        // 1. Fetch Papers
        const { data: papers, error: papersError } = await supabase
            .from('papers')
            .select('*')
            .order('year', { ascending: false });
        
        if (papersError) throw papersError;
        
        const paperList = papers || [];
        if (paperList.length === 0) {
             setExams([]);
             setLoadingExams(false);
             return;
        }

        // 2. Fetch All Questions
        const { data: questions, error: questionsError } = await supabase
            .from('questions')
            .select('*');

        if (questionsError) throw questionsError;

        // 3. Reconstruct ExamPaper objects
        const reconstructedExams: ExamPaper[] = paperList.map((p: any) => {
            const paperQuestions = questions?.filter((q: any) => q.paper_id === p.id) || [];
            
            // Group by section
            const sectionsMap: {[key: string]: Question[]} = {};
            
            paperQuestions.forEach((q: any) => {
                const secName = q.section_name || 'General';
                if (!sectionsMap[secName]) sectionsMap[secName] = [];
                sectionsMap[secName].push({
                   id: q.id,
                   text: q.text,
                   imageUrl: q.image_url,
                   type: q.type,
                   options: q.options,
                   correctAnswer: q.correct_answer,
                   marks: q.marks,
                   negativeMarks: q.negative_marks,
                   category: q.category
                });
            });

            const sections: Section[] = Object.keys(sectionsMap).map((secName, idx) => ({
                id: `sec-${p.id}-${idx}`,
                name: secName,
                questions: sectionsMap[secName]
            }));

            return {
                id: p.id,
                title: p.title,
                year: p.year,
                examType: p.exam_type,
                durationMinutes: p.duration_minutes || 120,
                isPremium: p.is_premium,
                sections: sections
            };
        });

        setExams(reconstructedExams);

    } catch (err) {
        console.error("Error fetching exams:", err);
    } finally {
        setLoadingExams(false);
    }
  };

  // ✅ DELETE FUNCTION
  const handleDeleteExam = async (examId: string) => {
    try {
        // 1. Delete attempts related to this paper
        const { error: attemptsError } = await supabase
            .from('user_attempts')
            .delete()
            .eq('paper_id', examId);
        
        if (attemptsError) {
             console.warn("Could not delete associated attempts:", attemptsError);
             // We proceed, as they might cascade or not exist
        }

        // 2. Delete questions related to this paper
        const { error: questionsError } = await supabase
            .from('questions')
            .delete()
            .eq('paper_id', examId);
        
        if (questionsError) throw questionsError;

        // 3. Delete the paper itself
        const { error: paperError } = await supabase
            .from('papers')
            .delete()
            .eq('id', examId);
        
        if (paperError) throw paperError;

        // Update local state - remove deleted exam
        setExams(prev => prev.filter(exam => exam.id !== examId));
        if (selectedExamId === examId) setSelectedExamId(null);
        
        alert('✅ Exam deleted successfully!');
    } catch (error: any) {
        console.error('Delete error:', error);
        alert('❌ Failed to delete: ' + (error.message || error));
    }
  };

  // Helper: Convert Base64 to Blob
  const base64ToBlob = async (url: string): Promise<Blob> => {
    try {
        const res = await fetch(url);
        return await res.blob();
    } catch (e) {
        console.error("Blob conversion failed", e);
        throw e;
    }
  }

  const handleAdminSave = async (savedExam: ExamPaper) => {
    try {
        console.log("Saving exam...", savedExam);

        // Check for session first
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
            throw new Error("You are not logged in. Please log in again.");
        }

        // 1. Prepare Paper Payload
        // Check if ID is a valid UUID (usually 36 chars) or if we should treat it as new
        const isNewExam = !savedExam.id || savedExam.id.toString().startsWith('temp') || savedExam.id.length < 20;

        const paperPayload: any = {
            title: savedExam.title,
            year: savedExam.year,
            exam_type: savedExam.examType,
            duration_minutes: savedExam.durationMinutes,
            is_premium: savedExam.isPremium,
        };

        if (!isNewExam) {
            paperPayload.id = savedExam.id;
        }

        console.log("Upserting paper...", paperPayload);

        const { data: paperData, error: paperError } = await supabase
            .from('papers')
            .upsert(paperPayload)
            .select()
            .single();

        if (paperError) throw paperError;
        if (!paperData) throw new Error("No data returned from paper save");
        
        const paperId = paperData.id;
        console.log("Paper saved with ID:", paperId);

        // 2. Delete existing questions for this paper (simplest update strategy)
        const { error: deleteError } = await supabase
            .from('questions')
            .delete()
            .eq('paper_id', paperId);
            
        if (deleteError) throw deleteError;

        // 3. Prepare Bulk Insert Data
        const questionsToInsert = [];

        for (const section of savedExam.sections) {
            for (const q of section.questions) {
                let finalImageUrl = q.imageUrl;

                // Upload Image if it's base64 (newly added)
                if (q.imageUrl && q.imageUrl.startsWith('data:')) {
                    try {
                        const blob = await base64ToBlob(q.imageUrl);
                        const fileName = `${paperId}/${Date.now()}-${Math.random().toString(36).substring(7)}.png`;
                        const { data: uploadData, error: uploadError } = await supabase.storage
                            .from('exam-images')
                            .upload(fileName, blob);
                        
                        if (uploadError) {
                            console.error("Image upload failed", uploadError);
                        } else {
                            const { data: { publicUrl } } = supabase.storage.from('exam-images').getPublicUrl(fileName);
                            finalImageUrl = publicUrl;
                        }
                    } catch (imgErr) {
                        console.error("Image processing error", imgErr);
                    }
                }

                questionsToInsert.push({
                    paper_id: paperId,
                    section_name: section.name,
                    text: q.text,
                    image_url: finalImageUrl,
                    type: q.type,
                    marks: q.marks,
                    negative_marks: q.negativeMarks,
                    options: q.options || [], 
                    correct_answer: q.correctAnswer, 
                    category: q.category
                });
            }
        }
        
        // 4. Perform Bulk Insert
        if (questionsToInsert.length > 0) {
            console.log("Inserting questions...", questionsToInsert.length);
            const { error: insertError } = await supabase.from('questions').insert(questionsToInsert);
            if (insertError) throw insertError;
        }

        await fetchExams();
        alert('✅ Exam saved successfully!');
    } catch (error: any) {
        console.error('Save error details:', error);
        
        let msg = "Unknown error";
        if (typeof error === 'string') {
            msg = error;
        } else if (error instanceof Error) {
            msg = error.message;
        } else if (typeof error === 'object' && error !== null) {
            const sbError = error as any;
            if (sbError.message) {
                msg = sbError.message;
                if (sbError.details) msg += ` (${sbError.details})`;
                if (sbError.hint) msg += ` Hint: ${sbError.hint}`;
            } else {
                try {
                    msg = JSON.stringify(error);
                } catch {
                    msg = "Object (serialization failed)";
                }
            }
        }
        
        alert('❌ Failed to save. ' + msg);
    }
  };

  const handleStudentLogin = (details: {name: string, email: string, age?: string}) => {
      setStudentDetails(prev => ({ ...prev, ...details }));
      setIsAuthenticatedStudent(true);
      checkUserSession(); // Sync premium status
      setView('DASHBOARD');
  };

  const handleBackToHome = () => {
      setView('HOMEPAGE');
  };

  const handleInstructorLogin = () => {
      setIsAuthenticatedInstructor(true);
      setView('ADMIN');
  };

  const startExamFlow = (examId: string) => {
    setSelectedExamId(examId);
    setView('INSTRUCTIONS');
  };

  // Callback to update local state immediately after profile change
  const handleProfileUpdate = (newName: string) => {
      setStudentDetails(prev => ({
          ...prev,
          name: newName
      }));
  };

  const calculateScore = (exam: ExamPaper, responses: UserResponse) => {
    let score = 0;
    let maxScore = 0;
    let correctCount = 0;
    let wrongCount = 0;

    exam.sections.forEach(sec => {
      sec.questions.forEach(q => {
        const userAns = responses[q.id];
        maxScore += q.marks;

        let isCorrect = false;
        let isAttempted = userAns !== undefined && userAns !== '' && (Array.isArray(userAns) ? userAns.length > 0 : true);

        if (!isAttempted) return;

        if (q.type === QuestionType.NAT || q.type === QuestionType.MCQ) {
            if (String(userAns).trim().toLowerCase() === String(q.correctAnswer).trim().toLowerCase()) {
                isCorrect = true;
            }
        } else if (q.type === QuestionType.MSQ) {
            const userArr = Array.isArray(userAns) ? userAns.sort() : [];
            const correctArr = Array.isArray(q.correctAnswer) ? [...q.correctAnswer].sort() : [];
            if (JSON.stringify(userArr) === JSON.stringify(correctArr)) {
                isCorrect = true;
            }
        }

        if (isCorrect) {
            score += q.marks;
            correctCount++;
        } else {
            score -= q.negativeMarks;
            wrongCount++;
        }
      });
    });

    const accuracy = (correctCount + wrongCount) > 0 ? (correctCount / (correctCount + wrongCount)) * 100 : 0;
    return { score, maxScore, accuracy };
  };

  const handleExamSubmit = async (responses: UserResponse, timeSpent: number) => {
    setSessionResponses(responses);
    
    // Ensure selectedExam is valid
    const selectedExam = exams.find(e => e.id === selectedExamId);
    if (!selectedExam) {
        console.error("No exam selected during submission");
        // Force transition to result or dashboard if exam is missing
        setView('DASHBOARD');
        return;
    }

    try {
        let scoreData = calculateScore(selectedExam, responses);
        const safeTimeSpent = Math.max(0, Math.floor(timeSpent || 0));

        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
            console.log("Saving attempt to Supabase...");
            const { error: insertError } = await supabase.from('user_attempts').insert([{
                user_id: session.user.id,
                paper_id: selectedExam.id, // Use explicitly selected ID
                responses: responses,
                time_spent: safeTimeSpent,
                score: scoreData.score,
                max_score: scoreData.maxScore,
                accuracy: scoreData.accuracy
            }]);

            if (insertError) {
                console.error("Supabase insert error:", insertError);
                // We do NOT block showing the result screen on a DB error
                // alert("Note: Results could not be saved to history due to a network error.");
            } else {
                console.log("Attempt saved successfully.");
            }
        }
    } catch (error) {
        console.error("Critical error during exam submission:", error);
    } finally {
        // ALWAYS transition to result screen so the user doesn't feel the app is broken
        setView('RESULT');
    }
  };

  const handleUpgrade = async (plan: string) => {
      const { data: { session } } = await supabase.auth.getSession();
      
      if (!session?.user) {
          alert("Please login to upgrade.");
          setView('LOGIN');
          return;
      }

      try {
          const { data: orderData, error: orderError } = await supabase.functions.invoke('create-order', {
              body: { user_id: session.user.id }
          });

          if (orderError) throw new Error("Failed to create order.");

          const options = {
              key: RAZORPAY_KEY_ID, 
              amount: orderData.amount,
              currency: orderData.currency,
              name: "Crinspire",
              description: `Upgrade to ${plan}`,
              order_id: orderData.id,
              prefill: {
                  name: studentDetails.name,
                  email: studentDetails.email,
              },
              theme: { color: "#1F2937" },
              handler: async function (response: RazorpayPaymentHandlerResponse) {
                  const { data: verifyData, error: verifyError } = await supabase.functions.invoke('verify-payment', {
                      body: {
                          razorpay_order_id: response.razorpay_order_id,
                          razorpay_payment_id: response.razorpay_payment_id,
                          razorpay_signature: response.razorpay_signature,
                          user_id: session.user.id
                      }
                  });

                  if (verifyError || !verifyData.success) {
                      alert("Payment verification failed.");
                  } else {
                      setSubscription('PRO_SAVER');
                      await checkUserSession();
                      alert("Payment Successful! Premium features unlocked.");
                      setView('DASHBOARD');
                  }
              }
          };

          if (!window.Razorpay) {
              alert("Razorpay SDK not loaded.");
              return;
          }

          const rzp = new window.Razorpay(options);
          rzp.open();

      } catch (err: any) {
          console.error("Payment Error:", err);
          alert(err.message || "Something went wrong.");
      }
  };

  const selectedExam = exams.find(e => e.id === selectedExamId);

  // --- Views ---

  if (view === 'HOMEPAGE') {
    return (
      <HomePage 
        onLogin={() => setView('LOGIN')}
        onPricing={() => setView('PRICING')}
        onGetStarted={() => setView('LOGIN')}
        onDashboard={() => {
            if (isAuthenticatedStudent) {
                setView('DASHBOARD');
            } else {
                setView('LOGIN');
            }
        }}
      />
    );
  }

  if (view === 'PRICING') {
    return (
      <PricingPage 
        onBack={() => setView('HOMEPAGE')}
        onSelectPlan={(plan) => handleUpgrade(plan)}
      />
    );
  }

  if (view === 'LOGIN') {
      return (
        <LoginScreen 
            onInstructorLogin={handleInstructorLogin} 
            onStudentLogin={handleStudentLogin}
            onGuestAccess={handleBackToHome}
        />
      );
  }

  if (view === 'ADMIN') {
    if (!isAuthenticatedInstructor) {
        setView('LOGIN');
        return null;
    }
    return (
        <AdminPanel 
            existingExams={exams} 
            onSave={handleAdminSave} 
            onDelete={handleDeleteExam} 
            onBack={() => setView('LOGIN')} 
        />
    );
  }

  if (view === 'INSTRUCTIONS') {
    if (!selectedExam) return <div>Error loading exam.</div>;
    return (
        <InstructionScreen 
            onStart={() => setView('EXAM')} 
            examName={selectedExam.title} 
            studentName={studentDetails.name}
            email={studentDetails.email}
        />
    );
  }

  if (view === 'EXAM') {
    if (!selectedExam) return <div>Error loading exam.</div>;
    return <StudentExamInterface exam={selectedExam} onSubmit={handleExamSubmit} />;
  }

  if (view === 'RESULT') {
    if (!selectedExam) return <div>Error loading results.</div>;
    return <ResultScreen exam={selectedExam} responses={sessionResponses} onHome={() => setView('DASHBOARD')} />;
  }

  // --- DASHBOARD VIEW (Authenticated) ---
  if (view === 'DASHBOARD') {
      return (
          <div className="min-h-screen bg-[#F9FAFB]">
              {/* Dashboard Navbar */}
              <nav className="h-16 border-b border-[#E5E7EB] bg-white flex items-center justify-between px-6 lg:px-12 sticky top-0 z-50 shadow-sm">
                {/* Logo Section */}
                <div className="flex items-center gap-3 cursor-default">
                    <CrinspireLogo style={{ width: '35px', height: '35px' }} />
                    <h1 className="text-[25px] font-bold tracking-tight text-[#1F2937]" style={{ fontFamily: 'Chokokutai' }}>Crinspire</h1>
                </div>
                <div className="flex items-center gap-4">
                    {subscription === 'FREE' && (
                    <button onClick={() => setView('PRICING')} className="hidden md:flex items-center gap-2 text-xs font-bold bg-[#FCD34D]/20 text-[#B45309] px-3 py-1.5 rounded-full border border-[#FCD34D]">
                        <Crown size={14}/> Upgrade to Pro
                    </button>
                    )}
                    <button 
                        onClick={async () => {
                            await supabase.auth.signOut();
                            setIsAuthenticatedStudent(false);
                            setView('LOGIN');
                        }}
                        className="text-sm font-medium text-[#EF4444] hover:text-[#B91C1C] transition-colors flex items-center gap-2 px-3 py-1.5 rounded hover:bg-[#FEE2E2]"
                    >
                        <LogOut size={14} /> Logout
                    </button>
                </div>
              </nav>

              <ProfileDashboard 
                studentDetails={studentDetails}
                exams={exams}
                subscription={subscription}
                onStartExam={startExamFlow}
                onUpgrade={() => setView('PRICING')}
                onProfileUpdate={handleProfileUpdate}
              />
          </div>
      );
  }

  return null;
};

export default App;