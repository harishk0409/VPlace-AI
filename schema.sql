CREATE TABLE users(id serial PRIMARY KEY,name text NOT NULL,email text UNIQUE NOT NULL,pw text NOT NULL,target_role text DEFAULT 'Software Engineer',skills text[] DEFAULT '{}',dept text,programme text,daily_target int NOT NULL DEFAULT 3,weekly_target int NOT NULL DEFAULT 15,targets_configured boolean NOT NULL DEFAULT false,created_at timestamptz DEFAULT now());
CREATE TABLE problems(id serial PRIMARY KEY,title text,slug text,topic text,difficulty text);
CREATE TABLE mcq(id serial PRIMARY KEY,topic text,q text,options jsonb,answer int,expl text);
CREATE TABLE interview(id serial PRIMARY KEY,category text,q text,tip text);
CREATE TABLE attempts(id serial PRIMARY KEY,user_id int REFERENCES users ON DELETE CASCADE,kind text,ref_id int,topic text,correct boolean,created_at timestamptz DEFAULT now());
CREATE INDEX ON attempts(user_id,created_at);
CREATE TABLE email_report_log(user_id int NOT NULL REFERENCES users ON DELETE CASCADE,send_date date NOT NULL,kind text NOT NULL CHECK(kind IN ('morning','evening')),status text NOT NULL DEFAULT 'sending',attempts int NOT NULL DEFAULT 1,updated_at timestamptz NOT NULL DEFAULT now(),sent_at timestamptz,PRIMARY KEY(user_id,send_date,kind));
CREATE TABLE resumes(id serial PRIMARY KEY,user_id int REFERENCES users ON DELETE CASCADE,role text,score int,created_at timestamptz DEFAULT now());
INSERT INTO problems(title,slug,topic,difficulty) VALUES
('Two Sum','two-sum','Arrays','Easy'),('Contains Duplicate','contains-duplicate','Arrays','Easy'),('Best Time to Buy and Sell Stock','best-time-to-buy-and-sell-stock','Arrays','Easy'),
('Maximum Subarray','maximum-subarray','Arrays','Medium'),('Product of Array Except Self','product-of-array-except-self','Arrays','Medium'),('3Sum','3sum','Arrays','Medium'),
('Valid Anagram','valid-anagram','Strings','Easy'),('Valid Parentheses','valid-parentheses','Stacks','Easy'),('Group Anagrams','group-anagrams','Strings','Medium'),
('Longest Substring Without Repeating Characters','longest-substring-without-repeating-characters','Strings','Medium'),('Binary Search','binary-search','Searching','Easy'),
('Reverse Linked List','reverse-linked-list','Linked List','Easy'),('Linked List Cycle','linked-list-cycle','Linked List','Easy'),('Merge Two Sorted Lists','merge-two-sorted-lists','Linked List','Easy'),
('Invert Binary Tree','invert-binary-tree','Trees','Easy'),('Maximum Depth of Binary Tree','maximum-depth-of-binary-tree','Trees','Easy'),('Number of Islands','number-of-islands','Graphs','Medium'),
('Course Schedule','course-schedule','Graphs','Medium'),('Climbing Stairs','climbing-stairs','DP','Easy'),('Coin Change','coin-change','DP','Medium'),
('Longest Increasing Subsequence','longest-increasing-subsequence','DP','Medium'),('Merge Intervals','merge-intervals','Arrays','Medium'),('Top K Frequent Elements','top-k-frequent-elements','Heaps','Medium'),
('LRU Cache','lru-cache','Design','Medium'),('Word Break','word-break','DP','Medium');
INSERT INTO mcq(topic,q,options,answer,expl) VALUES
('Quant','A train 120 m long passes a pole in 6 s. Its speed in km/h?','["54","72","60","80"]',1,'120/6 = 20 m/s = 72 km/h.'),
('Quant','If 20% of x is 50, x = ?','["200","250","300","150"]',1,'x = 50/0.2 = 250.'),
('Quant','A can do a job in 10 days, B in 15. Together?','["5","6","8","7.5"]',1,'1/10+1/15 = 1/6 → 6 days.'),
('Quant','Simple interest on ₹1000 at 10% for 2 years?','["100","200","210","120"]',1,'1000×10×2/100 = 200.'),
('Logical','Series: 2, 6, 12, 20, 30, ?','["40","42","44","38"]',1,'Differences 4,6,8,10,12 → 42.'),
('Logical','All cats are animals. Some animals are pets. Which is certain?','["All cats are pets","Some cats are pets","No cat is a pet","None follows"]',3,'No definite link between cats and pets.'),
('Verbal','Synonym of "ephemeral":','["Lasting","Short-lived","Heavy","Bright"]',1,'Ephemeral = lasting a very short time.'),
('CS Core','Time complexity of binary search?','["O(n)","O(log n)","O(n log n)","O(1)"]',1,'Halves the search space each step.'),
('CS Core','Which data structure is used for BFS?','["Stack","Queue","Heap","Tree"]',1,'BFS uses a FIFO queue.'),
('CS Core','Which SQL clause filters groups after aggregation?','["WHERE","HAVING","GROUP BY","ORDER BY"]',1,'HAVING filters aggregated groups.'),
('CS Core','Which is NOT an OS process state?','["Ready","Running","Compiled","Waiting"]',2,'Compiled is not a process state.'),
('CS Core','A deadlock needs all EXCEPT:','["Mutual exclusion","Hold and wait","Preemption","Circular wait"]',2,'Deadlock requires NO preemption.');
INSERT INTO interview(category,q,tip) VALUES
('HR','Tell me about yourself.','Past → present → future in 60-90 seconds, tied to the role.'),
('HR','Why should we hire you?','Match 2-3 of your strongest skills to the job description.'),
('HR','Describe a conflict in a team and how you handled it.','Use STAR: Situation, Task, Action, Result.'),
('HR','Where do you see yourself in 5 years?','Show growth aligned with the company.'),
('Technical','Explain the difference between process and thread.','Memory space, context switching cost, communication.'),
('Technical','What is normalization? Explain 1NF, 2NF, 3NF.','Give a small table example for each.'),
('Technical','Explain OOP pillars with real examples.','Encapsulation, abstraction, inheritance, polymorphism.'),
('Technical','HashMap vs TreeMap: internals and complexity?','Hash buckets O(1) avg vs red-black tree O(log n).'),
('Technical','What happens when you type a URL in the browser?','DNS → TCP/TLS → HTTP → render.'),
('Project','Walk me through your best project architecture.','Problem, stack, your contribution, a hard bug, outcome metrics.'),
('Project','What would you improve in your project?','Scalability, tests, security — show self-awareness.'),
('System','How would you design a URL shortener?','Hashing/base62, DB, cache, scaling reads.');

-- LeetCode 75 import (safe to run more than once)
ALTER TABLE problems ADD COLUMN IF NOT EXISTS lc_no int;
ALTER TABLE problems ADD COLUMN IF NOT EXISTS lc75 boolean DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS problems_slug_idx ON problems(slug);
INSERT INTO problems(title,slug,topic,difficulty,lc_no,lc75) VALUES
('Merge Strings Alternately','merge-strings-alternately','Array / String','Easy',1768,true),
('Greatest Common Divisor of Strings','greatest-common-divisor-of-strings','Array / String','Easy',1071,true),
('Kids With the Greatest Number of Candies','kids-with-the-greatest-number-of-candies','Array / String','Easy',1431,true),
('Can Place Flowers','can-place-flowers','Array / String','Easy',605,true),
('Reverse Vowels of a String','reverse-vowels-of-a-string','Array / String','Easy',345,true),
('Reverse Words in a String','reverse-words-in-a-string','Array / String','Medium',151,true),
('Product of Array Except Self','product-of-array-except-self','Array / String','Medium',238,true),
('Increasing Triplet Subsequence','increasing-triplet-subsequence','Array / String','Medium',334,true),
('String Compression','string-compression','Array / String','Medium',443,true),
('Move Zeroes','move-zeroes','Two Pointers','Easy',283,true),
('Is Subsequence','is-subsequence','Two Pointers','Easy',392,true),
('Container With Most Water','container-with-most-water','Two Pointers','Medium',11,true),
('Max Number of K-Sum Pairs','max-number-of-k-sum-pairs','Two Pointers','Medium',1679,true),
('Maximum Average Subarray I','maximum-average-subarray-i','Sliding Window','Easy',643,true),
('Maximum Number of Vowels in a Substring of Given Length','maximum-number-of-vowels-in-a-substring-of-given-length','Sliding Window','Medium',1456,true),
('Max Consecutive Ones III','max-consecutive-ones-iii','Sliding Window','Medium',1004,true),
('Longest Subarray of 1''s After Deleting One Element','longest-subarray-of-1s-after-deleting-one-element','Sliding Window','Medium',1493,true),
('Find the Highest Altitude','find-the-highest-altitude','Prefix Sum','Easy',1732,true),
('Find Pivot Index','find-pivot-index','Prefix Sum','Easy',724,true),
('Find the Difference of Two Arrays','find-the-difference-of-two-arrays','Hash Map / Set','Easy',2215,true),
('Unique Number of Occurrences','unique-number-of-occurrences','Hash Map / Set','Easy',1207,true),
('Determine if Two Strings Are Close','determine-if-two-strings-are-close','Hash Map / Set','Medium',1657,true),
('Equal Row and Column Pairs','equal-row-and-column-pairs','Hash Map / Set','Medium',2352,true),
('Removing Stars From a String','removing-stars-from-a-string','Stack','Medium',2390,true),
('Asteroid Collision','asteroid-collision','Stack','Medium',735,true),
('Decode String','decode-string','Stack','Medium',394,true),
('Number of Recent Calls','number-of-recent-calls','Queue','Easy',933,true),
('Dota2 Senate','dota2-senate','Queue','Medium',649,true),
('Delete the Middle Node of a Linked List','delete-the-middle-node-of-a-linked-list','Linked List','Medium',2095,true),
('Odd Even Linked List','odd-even-linked-list','Linked List','Medium',328,true),
('Reverse Linked List','reverse-linked-list','Linked List','Easy',206,true),
('Maximum Twin Sum of a Linked List','maximum-twin-sum-of-a-linked-list','Linked List','Medium',2130,true),
('Maximum Depth of Binary Tree','maximum-depth-of-binary-tree','Binary Tree - DFS','Easy',104,true),
('Leaf-Similar Trees','leaf-similar-trees','Binary Tree - DFS','Easy',872,true),
('Count Good Nodes in Binary Tree','count-good-nodes-in-binary-tree','Binary Tree - DFS','Medium',1448,true),
('Path Sum III','path-sum-iii','Binary Tree - DFS','Medium',437,true),
('Longest ZigZag Path in a Binary Tree','longest-zigzag-path-in-a-binary-tree','Binary Tree - DFS','Medium',1372,true),
('Lowest Common Ancestor of a Binary Tree','lowest-common-ancestor-of-a-binary-tree','Binary Tree - DFS','Medium',236,true),
('Binary Tree Right Side View','binary-tree-right-side-view','Binary Tree - BFS','Medium',199,true),
('Maximum Level Sum of a Binary Tree','maximum-level-sum-of-a-binary-tree','Binary Tree - BFS','Medium',1161,true),
('Search in a Binary Search Tree','search-in-a-binary-search-tree','Binary Search Tree','Easy',700,true),
('Delete Node in a BST','delete-node-in-a-bst','Binary Search Tree','Medium',450,true),
('Keys and Rooms','keys-and-rooms','Graphs - DFS','Medium',841,true),
('Number of Provinces','number-of-provinces','Graphs - DFS','Medium',547,true),
('Reorder Routes to Make All Paths Lead to the City Zero','reorder-routes-to-make-all-paths-lead-to-the-city-zero','Graphs - DFS','Medium',1466,true),
('Evaluate Division','evaluate-division','Graphs - DFS','Medium',399,true),
('Nearest Exit from Entrance in Maze','nearest-exit-from-entrance-in-maze','Graphs - BFS','Medium',1926,true),
('Rotting Oranges','rotting-oranges','Graphs - BFS','Medium',994,true),
('Kth Largest Element in an Array','kth-largest-element-in-an-array','Heap / Priority Queue','Medium',215,true),
('Smallest Number in Infinite Set','smallest-number-in-infinite-set','Heap / Priority Queue','Medium',2336,true),
('Maximum Subsequence Score','maximum-subsequence-score','Heap / Priority Queue','Medium',2542,true),
('Total Cost to Hire K Workers','total-cost-to-hire-k-workers','Heap / Priority Queue','Medium',2462,true),
('Guess Number Higher or Lower','guess-number-higher-or-lower','Binary Search','Easy',374,true),
('Successful Pairs of Spells and Potions','successful-pairs-of-spells-and-potions','Binary Search','Medium',2300,true),
('Find Peak Element','find-peak-element','Binary Search','Medium',162,true),
('Koko Eating Bananas','koko-eating-bananas','Binary Search','Medium',875,true),
('Letter Combinations of a Phone Number','letter-combinations-of-a-phone-number','Backtracking','Medium',17,true),
('Combination Sum III','combination-sum-iii','Backtracking','Medium',216,true),
('N-th Tribonacci Number','n-th-tribonacci-number','DP - 1D','Easy',1137,true),
('Min Cost Climbing Stairs','min-cost-climbing-stairs','DP - 1D','Easy',746,true),
('House Robber','house-robber','DP - 1D','Medium',198,true),
('Domino and Tromino Tiling','domino-and-tromino-tiling','DP - 1D','Medium',790,true),
('Unique Paths','unique-paths','DP - Multidimensional','Medium',62,true),
('Longest Common Subsequence','longest-common-subsequence','DP - Multidimensional','Medium',1143,true),
('Best Time to Buy and Sell Stock with Transaction Fee','best-time-to-buy-and-sell-stock-with-transaction-fee','DP - Multidimensional','Medium',714,true),
('Edit Distance','edit-distance','DP - Multidimensional','Medium',72,true),
('Counting Bits','counting-bits','Bit Manipulation','Easy',338,true),
('Single Number','single-number','Bit Manipulation','Easy',136,true),
('Minimum Flips to Make a OR b Equal to c','minimum-flips-to-make-a-or-b-equal-to-c','Bit Manipulation','Medium',1318,true),
('Implement Trie (Prefix Tree)','implement-trie-prefix-tree','Trie','Medium',208,true),
('Search Suggestions System','search-suggestions-system','Trie','Medium',1268,true),
('Non-overlapping Intervals','non-overlapping-intervals','Intervals','Medium',435,true),
('Minimum Number of Arrows to Burst Balloons','minimum-number-of-arrows-to-burst-balloons','Intervals','Medium',452,true),
('Daily Temperatures','daily-temperatures','Monotonic Stack','Medium',739,true),
('Online Stock Span','online-stock-span','Monotonic Stack','Medium',901,true)
ON CONFLICT (slug) DO UPDATE SET lc75=true, lc_no=EXCLUDED.lc_no;

-- Hints, interview answers, revision flags
ALTER TABLE mcq ADD COLUMN IF NOT EXISTS hint text;
ALTER TABLE interview ADD COLUMN IF NOT EXISTS answer text;
CREATE TABLE IF NOT EXISTS problem_flags(user_id int REFERENCES users ON DELETE CASCADE,problem_id int REFERENCES problems ON DELETE CASCADE,revision boolean DEFAULT false,PRIMARY KEY(user_id,problem_id));
UPDATE mcq SET hint=v.h FROM (VALUES (1,'Speed = distance / time, then convert m/s to km/h (multiply by 3.6).'),(2,'20% of x means 0.2 × x.'),(3,'Add their work rates: 1/10 + 1/15.'),(4,'SI = P × R × T / 100.'),(5,'Look at the differences between consecutive terms.'),(6,'Does anything link cats directly to pets?'),(7,'Think of something that lasts only a day.'),(8,'It halves the search space every step.'),(9,'BFS goes level by level. Which structure is first-in, first-out?'),(10,'It runs after GROUP BY, on aggregated values.'),(11,'Process states describe execution, not compilation.'),(12,'Deadlock needs resources that cannot be forcibly taken away.')) v(id,h) WHERE mcq.id=v.id;
UPDATE interview SET answer=v.a FROM (VALUES (1,'Hi, I''m <name>, a final-year <branch> student. I built <project> using <stack>, which taught me <skill>. I''m looking for a role where I can apply this and keep growing.'),(2,'I match your core requirements in <skills>, I ship projects end to end, and I learn fast. For example, <project and result>.'),(3,'Situation: we disagreed on <approach>. Task: deliver on time. Action: I listened, compared options with data, and we agreed on a trial. Result: <outcome>, and the team relationship improved.'),(4,'I want to become a strong engineer who owns features end to end, mentors juniors, and grows toward technical leadership in this company''s domain.'),(5,'A process has its own memory space; threads share their process''s memory and are cheaper to create and switch. Threads communicate easily but need synchronization; processes are isolated and safer.'),(6,'Normalization removes redundancy. 1NF: atomic values. 2NF: 1NF plus no partial dependency on part of a composite key. 3NF: 2NF plus no transitive dependency between non-key columns.'),(7,'Encapsulation: a bank account hides its balance behind methods. Abstraction: you drive a car without knowing the engine. Inheritance: Car extends Vehicle. Polymorphism: one draw() behaves differently per shape.'),(8,'HashMap uses hashing: O(1) average get/put, no ordering. TreeMap uses a red-black tree: O(log n), keys stay sorted, and it supports range queries like floorKey.'),(9,'DNS resolves the domain to an IP, a TCP connection is made (plus TLS for HTTPS), the browser sends an HTTP request, the server responds, and the browser parses HTML/CSS/JS and renders the page.'),(10,'State the problem, then the stack and layers (frontend, API, database), your own contribution, one hard bug you fixed, and a measurable result.'),(11,'Add automated tests, input validation and rate limiting, caching for hot queries, and indexing/pagination so it scales. Explain why each matters.'),(12,'Generate a unique ID (base62 of a counter or a hash), store id to URL in a database, redirect with 301/302, cache hot links in Redis, and scale reads with replicas and a CDN.')) v(id,a) WHERE interview.id=v.id;
